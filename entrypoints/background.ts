/**
 * Party Stream - Background Service Worker
 * Manage tab communication and capture state
 */

import { windowManager } from '@/services/window-manager';
import type { PipWindow, CaptureRegion, StreamerInfo } from '@/types';

// Pending region selection (Target page not yet specified)
interface PendingCapture {
  id: string;
  sourceTabId: number;
  region: CaptureRegion;
  streamerInfo: StreamerInfo;
  createdAt: number;
}

const pendingCaptures = new Map<string, PendingCapture>();

export default defineBackground(() => {
  console.log('[Party Stream] Background service worker started');

  // Store active capture streams
  const activeStreams = new Map<string, MediaStream>();

  // ===== Message Handling =====

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const { type, payload } = message;

    switch (type) {
      case 'REGION_SELECTED':
        handleRegionSelected(payload, sender.tab?.id);
        sendResponse({ success: true });
        return true;

      case 'GET_PENDING_CAPTURES':
        (async () => {
          const captures = await Promise.all(
            Array.from(pendingCaptures.values()).map(async (c) => {
              try {
                const tab = await browser.tabs.get(c.sourceTabId);
                return { ...c, isMuted: tab.mutedInfo?.muted || false };
              } catch {
                return { ...c, isMuted: false };
              }
            })
          );
          sendResponse({ captures });
        })();
        return true;

      case 'TOGGLE_PENDING_MUTE':
        (async () => {
          try {
            const tab = await browser.tabs.get(payload.tabId);
            const currentMuted = tab.mutedInfo?.muted || false;
            await browser.tabs.update(payload.tabId, { muted: !currentMuted });
          } catch (e) {
            console.error('Failed to toggle tab mute', e);
          }
        })();
        break;

      case 'DEPLOY_CAPTURE':
        handleDeployCapture(payload.captureId, payload.targetTabId)
          .then((result) => sendResponse(result))
          .catch((error) => sendResponse({ success: false, error: error.message }));
        return true;

      case 'REMOVE_PENDING_CAPTURE':
        pendingCaptures.delete(payload.captureId);
        break;

      case 'CLOSE_PIP':
        handleClosePip(payload.pipId);
        break;

      case 'UPDATE_VOLUME': {
        const pipWin = windowManager.getWindows().find((w: PipWindow) => w.id === payload.pipId);
        if (pipWin) {
          const isMuted = payload.volume === 0;
          windowManager.updateWindow(payload.pipId, { volume: payload.volume, isMuted });
          browser.tabs.sendMessage(pipWin.targetTabId, {
            type: 'UPDATE_PIP',
            payload: { pipId: payload.pipId, updates: { volume: payload.volume, isMuted } },
          });
          // Notify popup
          browser.runtime.sendMessage({ type: 'WINDOWS_UPDATED' }).catch(() => {});
        }
        break;
      }

      case 'TOGGLE_DEPLOYED_MUTE':
        handleToggleMute(payload.pipId);
        break;

      case 'RESTORE_PENDING_CAPTURE':
        handleRestorePendingCapture(payload.pipId);
        break;

      case 'GET_WINDOWS':
        sendResponse({ windows: windowManager.getWindows() });
        return true;

      case 'SET_ALL_DEPLOYED_MUTE': {
        // Applies to Deployed Windows Only
        const targetMuted = payload.isMuted;

        // 1. Mute/Unmute all Deployed Windows (PiP Players)
        const allWindows = windowManager.getWindows();
        allWindows.forEach((w) => {
          // Update internal state
          windowManager.updateWindow(w.id, { isMuted: targetMuted });
          // Notify Receiver
          if (w.targetTabId) {
            browser.tabs.sendMessage(w.targetTabId, {
              type: 'UPDATE_PIP',
              payload: { pipId: w.id, updates: { isMuted: targetMuted } },
            });
          }
        });
        break;
      }

      case 'SET_ALL_PENDING_MUTE': {
        const pendingMuted = payload.isMuted;
        // 2. Mute/Unmute all Pending Tabs (Source Tabs)
        pendingCaptures.forEach((p) => {
          browser.tabs.update(p.sourceTabId, { muted: pendingMuted }).catch((err) => {
            console.warn(`Failed to mute pending tab ${p.sourceTabId}`, err);
          });
        });
        break;
      }

      // ===== WebRTC Signal Forwarding =====
      case 'SIGNAL_OFFER':
        // Send to target Tab
        if (payload.targetTabId) {
          browser.tabs.sendMessage(payload.targetTabId, message);
        }
        break;

      case 'SIGNAL_ANSWER':
        // Send to source Tab
        if (payload.targetTabId) {
          browser.tabs.sendMessage(payload.targetTabId, message);
        }
        break;

      case 'SIGNAL_CANDIDATE':
        // Send to peer Tab
        if (payload.targetTabId) {
          browser.tabs.sendMessage(payload.targetTabId, message);
        }
        break;

      case 'UPDATE_PIP_STATE': {
        // Update PiP window state (e.g., corrected region) and broadcast to Receiver
        windowManager.updateWindow(payload.pipId, payload.updates);
        const pipWin = windowManager.getWindows().find((w: PipWindow) => w.id === payload.pipId);
        if (pipWin?.targetTabId) {
          browser.tabs.sendMessage(pipWin.targetTabId, {
            type: 'PIP_UPDATED',
            payload: { pipId: payload.pipId, updates: payload.updates },
          });
        }
        break;
      }

      case 'REFRESH_STREAM': {
        // Forward refresh request from target tab to source tab
        const pipWindow = windowManager.getWindows().find((w: PipWindow) => w.id === payload.pipId);
        if (pipWindow?.sourceTabId && pipWindow.captureId) {
          browser.tabs
            .sendMessage(pipWindow.sourceTabId, {
              type: 'REFRESH_STREAM',
              payload: { captureId: pipWindow.captureId },
            })
            .catch((e) => {
              console.error('[Party Stream] Failed to send refresh to source tab:', e);
            });
        }
        break;
      }
    }
  });

  // ===== Handler Functions =====

  function handleRegionSelected(
    payload: { region: CaptureRegion; streamerInfo: StreamerInfo },
    sourceTabId?: number
  ) {
    if (!sourceTabId) return;

    // Check if there's already a pending capture from this source tab
    // If so, replace it instead of creating a duplicate
    for (const [existingId, existingCapture] of pendingCaptures) {
      if (existingCapture.sourceTabId === sourceTabId) {
        pendingCaptures.delete(existingId);
        console.log('[Party Stream] Replacing existing pending capture from same tab:', existingId);
        break;
      }
    }

    // Check if there's already an active/deployed window from this source tab
    // If so, close it before creating a new pending capture
    const existingWindows = windowManager
      .getWindows()
      .filter((w: PipWindow) => w.sourceTabId === sourceTabId);
    for (const existingWindow of existingWindows) {
      console.log(
        '[Party Stream] Closing existing deployed window from same tab:',
        existingWindow.id
      );
      handleClosePip(existingWindow.id);
    }

    const captureId = `capture-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const pendingCapture: PendingCapture = {
      id: captureId,
      sourceTabId,
      region: payload.region,
      streamerInfo: payload.streamerInfo,
      createdAt: Date.now(),
    };

    pendingCaptures.set(captureId, pendingCapture);
    console.log('[Party Stream] Region saved, waiting for deployment:', pendingCapture);
  }

  async function handleDeployCapture(captureId: string, targetTabId?: number) {
    if (!targetTabId) {
      return { success: false, error: 'Target invalid' };
    }

    const pending = pendingCaptures.get(captureId);
    if (!pending) {
      return { success: false, error: 'Capture not found' };
    }

    // Prevent deploying to the same tab where capture was made
    if (targetTabId === pending.sourceTabId) {
      return { success: false, error: 'Cannot deploy to source tab' };
    }

    if (!windowManager.canAddWindow()) {
      return { success: false, error: 'Max windows reached' };
    }

    // Create window record
    const pipWindow = windowManager.addWindow({
      captureId,
      sourceTabId: pending.sourceTabId,
      targetTabId,
      streamerInfo: pending.streamerInfo,
      region: pending.region,
      position: { x: 100, y: 50 },
      size: { width: 480, height: 270 },
      isMuted: true,
      volume: 1,
      isVisible: true,
    });

    if (!pipWindow) {
      return { success: false, error: 'Failed to create window' };
    }

    // Auto-mute source tab to prevent double audio (User will hear audio in PiP)
    browser.tabs.update(pending.sourceTabId, { muted: true }).catch((e) => {
      console.warn('[Party Stream] Failed to auto-mute source tab:', e);
    });

    // 1. Notify source tab to start streaming (WebRTC Offer)
    try {
      await browser.tabs.sendMessage(pending.sourceTabId, {
        type: 'REQUEST_STREAM',
        payload: {
          targetTabId,
          captureId,
          region: pending.region,
          pipId: pipWindow.id,
        },
      });
    } catch (error) {
      console.error('[Party Stream] Cannot connect to source tab:', error);
      windowManager.removeWindow(pipWindow.id);
      return { success: false, error: 'Cannot connect to source tab (refresh maybe?)' };
    }

    // Remove pending state after successful stream request
    pendingCaptures.delete(captureId);

    // 2. Notify target tab to prepare for reception (PREPARE_PIP_RECEIVER)
    try {
      await browser.tabs.sendMessage(targetTabId, {
        type: 'PREPARE_PIP_RECEIVER',
        payload: {
          window: pipWindow,
          captureId,
        },
      });
      console.log('[Party Stream] Target page notified to receive:', pipWindow.id);
      return { success: true };
    } catch (error) {
      console.error('[Party Stream] Failed to send message, attempting injection:', error);
      // Fallback: Attempt to inject content script
      try {
        await browser.scripting.executeScript({
          target: { tabId: targetTabId },
          files: ['content-scripts/content.js'],
        });
        await new Promise((resolve) => setTimeout(resolve, 100));
        // Resend message
        await browser.tabs.sendMessage(targetTabId, {
          type: 'PREPARE_PIP_RECEIVER',
          payload: {
            window: pipWindow,
            captureId,
          },
        });
        return { success: true };
      } catch (injectError) {
        console.error('[Party Stream] Injection failed:', injectError);
        // Complete failure, rollback
        pendingCaptures.set(captureId, pending);
        windowManager.removeWindow(pipWindow.id);
        return { success: false, error: 'Cannot connect to target tab' };
      }
    }
  }

  function handleClosePip(pipId: string) {
    const stream = activeStreams.get(pipId);
    if (stream) {
      stream.getTracks().forEach((t: MediaStreamTrack) => t.stop());
      activeStreams.delete(pipId);
    }

    const windows = windowManager.getWindows();
    const pipWindow = windows.find((w: PipWindow) => w.id === pipId);
    const targetTabId = pipWindow?.targetTabId;
    const sourceTabId = pipWindow?.sourceTabId; // Record source tab ID
    const captureId = pipWindow?.captureId; // Get captureId for sender cleanup

    // Notify source tab to stop the stream sender
    if (sourceTabId && captureId) {
      browser.tabs
        .sendMessage(sourceTabId, {
          type: 'STOP_STREAM',
          payload: { captureId },
        })
        .catch(() => {
          // Source tab might be closed, ignore error
        });
    }

    // Notify target tab to destroy PiP overlay
    if (targetTabId) {
      browser.tabs
        .sendMessage(targetTabId, {
          type: 'CLOSE_PIP',
          payload: { pipId },
        })
        .catch(() => {
          // Page might be closed, ignore error
        });
    }

    windowManager.removeWindow(pipId);

    // If this source tab has no other PiP windows, try to restore mute state
    if (sourceTabId) {
      const remaining = windowManager.getWindows().filter((w) => w.sourceTabId === sourceTabId);
      if (remaining.length === 0) {
        browser.tabs.update(sourceTabId, { muted: false }).catch(() => {});
      }
    }

    if (targetTabId) {
      broadcastWindowsUpdate(targetTabId);
    }
  }

  function handleToggleMute(pipId: string) {
    windowManager.toggleMute(pipId);

    const windows = windowManager.getWindows();
    const pipWindow = windows.find((w: PipWindow) => w.id === pipId);

    if (pipWindow) {
      browser.tabs.sendMessage(pipWindow.targetTabId, {
        type: 'UPDATE_PIP',
        payload: {
          pipId,
          updates: { isMuted: pipWindow.isMuted },
        },
      });
    }
  }

  async function broadcastWindowsUpdate(targetTabId: number) {
    try {
      const windows = windowManager.getWindowsByTargetTab(targetTabId);
      await browser.tabs.sendMessage(targetTabId, {
        type: 'WINDOWS_UPDATE',
        payload: { windows },
      });
    } catch (error) {
      // Page might be closed
      console.warn('[Party Stream] Broadcast update failed:', error);
    }
  }

  function handleRestorePendingCapture(pipId: string) {
    const windows = windowManager.getWindows();
    const pipWindow = windows.find((w: PipWindow) => w.id === pipId);

    if (pipWindow) {
      const captureId = `capture-restored-${Date.now()}`;
      const pendingCapture: PendingCapture = {
        id: captureId,
        sourceTabId: pipWindow.sourceTabId,
        region: pipWindow.region,
        streamerInfo: pipWindow.streamerInfo,
        createdAt: Date.now(),
      };

      pendingCaptures.set(captureId, pendingCapture);
      console.log('[Party Stream] Restored from window to pending:', pendingCapture);

      // Close the window after restoring to pending
      handleClosePip(pipId);
    }
  }

  // ===== Listen for Tab Closing =====

  browser.tabs.onRemoved.addListener((tabId: number) => {
    for (const [id, capture] of pendingCaptures) {
      if (capture.sourceTabId === tabId) {
        pendingCaptures.delete(id);
      }
    }

    const windows = windowManager.getWindows();
    windows.forEach((w: PipWindow) => {
      if (w.sourceTabId === tabId || w.targetTabId === tabId) {
        handleClosePip(w.id);
      }
    });
  });
});
