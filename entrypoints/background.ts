/**
 * Party Stream - Background Service Worker
 * Manage tab communication and capture state
 */

import { windowManager } from '@/services/window-manager';
import type { PipWindow, CaptureRegion, StreamerInfo } from '@/types';
import type { Scene } from '@/types/scene';
import { fromPercentagePosition } from '@/services/scene-manager';
import { PLATFORM_LABELS } from '@/lib/platforms';

// Pending region selection (Target page not yet specified)
interface PendingCapture {
  id: string;
  sourceTabId: number;
  region: CaptureRegion;
  streamerInfo: StreamerInfo;
  createdAt: number;
  volume?: number; // 0 means muted
}

const pendingCaptures = new Map<string, PendingCapture>();
// Helper: Find existing tab by URL (fuzzy match)
async function findTabByUrl(url: string): Promise<number | null> {
  const tabs = await browser.tabs.query({});
  // Simple check: does the tab's URL include the room ID or key part of the scene URL?
  // Since URLs might change (e.g. redirects), we try to be smart.
  // Ideally, use exact match or platform specifics.
  // For now: exact match or contains
  const target = new URL(url);

  for (const tab of tabs) {
    if (!tab.url || !tab.id) continue;
    try {
      const current = new URL(tab.url);
      if (current.hostname === target.hostname && current.pathname === target.pathname) {
        return tab.id;
      }
    } catch {
      // Ignore invalid URLs
    }
  }
  return null;
}

// Helper: Wait for tab to be complete
function waitForTabComplete(tabId: number, timeoutMs = 15000): Promise<boolean> {
  return new Promise((resolve) => {
    // eslint-disable-next-line prefer-const
    let timer: NodeJS.Timeout;
    const listener = (id: number, changeInfo: { status?: string }) => {
      if (id === tabId && changeInfo.status === 'complete') {
        clearTimeout(timer);
        browser.tabs.onUpdated.removeListener(listener);
        resolve(true);
      }
    };

    browser.tabs.onUpdated.addListener(listener);

    // Check if already complete
    browser.tabs
      .get(tabId)
      .then((tab) => {
        if (tab.status === 'complete') {
          clearTimeout(timer);
          browser.tabs.onUpdated.removeListener(listener);
          resolve(true);
        }
      })
      .catch(() => {});

    timer = setTimeout(() => {
      browser.tabs.onUpdated.removeListener(listener);
      resolve(false);
    }, timeoutMs);
  });
}

export default defineBackground(() => {
  // Keep startup quiet in production; logs should be actionable.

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
          const items = Array.from(pendingCaptures.values());
          const captures = await Promise.all(
            items.map(async (c) => {
              let tabMuted = false;
              try {
                const tab = await browser.tabs.get(c.sourceTabId);
                tabMuted = tab.mutedInfo?.muted ?? false;
              } catch {
                // Tab may be closed; keep default.
              }
              return {
                ...c,
                volume: c.volume ?? 0, // Default PiP volume to muted
                tabMuted,
              };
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
            sendResponse({ success: true });
          } catch (e) {
            console.error('[Party Stream] Failed to toggle tab mute:', e);
            sendResponse({ success: false, error: String(e) });
          }
        })();
        return true;

      case 'DEPLOY_CAPTURE':
        handleDeployCapture(payload.captureId, payload.targetTabId)
          .then((result) => sendResponse(result))
          .catch((error) => sendResponse({ success: false, error: error.message }));
        return true;

      case 'REMOVE_PENDING_CAPTURE':
        pendingCaptures.delete(payload.captureId);
        sendResponse({ success: true });
        return true;

      case 'CLOSE_PIP':
        handleClosePip(payload.pipId);
        sendResponse({ success: true });
        return true;

      case 'UPDATE_VOLUME': {
        const pipWin = windowManager.getWindows().find((w: PipWindow) => w.id === payload.pipId);
        if (pipWin) {
          windowManager.updateWindow(payload.pipId, { volume: payload.volume });
          browser.tabs
            .sendMessage(pipWin.targetTabId, {
              type: 'UPDATE_PIP',
              payload: { pipId: payload.pipId, updates: { volume: payload.volume } },
            })
            .catch((e) => console.warn('[Party Stream] Failed to update PIP:', e));
          // Notify popup
          browser.runtime.sendMessage({ type: 'WINDOWS_UPDATED' }).catch(() => {
            // Popup may be closed, ignore
          });
        }
        sendResponse({ success: true });
        return true;
      }

      case 'TOGGLE_DEPLOYED_MUTE':
        handleToggleMute(payload.pipId);
        sendResponse({ success: true });
        return true;

      case 'RESTORE_PENDING_CAPTURE':
        handleRestorePendingCapture(payload.pipId);
        sendResponse({ success: true });
        return true;

      case 'GET_WINDOWS':
        sendResponse({ windows: windowManager.getWindows() });
        return true;

      case 'SET_ALL_DEPLOYED_MUTE': {
        // Applies to Deployed Windows Only - set volume to 0 for mute, restore to 100 for unmute
        const targetVolume = payload.mute ? 0 : 100;

        // Mute/Unmute all Deployed Windows (PiP Players)
        const allWindows = windowManager.getWindows();
        allWindows.forEach((w) => {
          // Update internal state
          windowManager.updateWindow(w.id, { volume: targetVolume });
          // Notify Receiver
          if (w.targetTabId) {
            browser.tabs
              .sendMessage(w.targetTabId, {
                type: 'UPDATE_PIP',
                payload: { pipId: w.id, updates: { volume: targetVolume } },
              })
              .catch((e) => console.warn('[Party Stream] Failed to update PIP:', e));
          }
        });
        sendResponse({ success: true });
        return true;
      }

      case 'SET_ALL_PENDING_MUTE': {
        // Backward compatible: older callers used `isMuted`, current UI uses `mute`.
        const pendingMuted =
          typeof payload.mute === 'boolean'
            ? payload.mute
            : typeof payload.isMuted === 'boolean'
              ? payload.isMuted
              : false;
        // Mute/Unmute all Pending Tabs (Source Tabs)
        pendingCaptures.forEach((p) => {
          browser.tabs.update(p.sourceTabId, { muted: pendingMuted }).catch((err) => {
            console.warn(`[Party Stream] Failed to mute pending tab ${p.sourceTabId}:`, err);
          });
        });
        sendResponse({ success: true });
        return true;
      }

      // ===== WebRTC Signal Forwarding =====
      case 'SIGNAL_OFFER':
        // Send to target Tab
        if (payload.targetTabId) {
          browser.tabs.sendMessage(payload.targetTabId, message).catch((e) => {
            console.warn('[Party Stream] Failed to forward SIGNAL_OFFER:', e);
          });
        }
        break;

      case 'SIGNAL_ANSWER':
        // Send to source Tab
        if (payload.targetTabId) {
          browser.tabs.sendMessage(payload.targetTabId, message).catch((e) => {
            console.warn('[Party Stream] Failed to forward SIGNAL_ANSWER:', e);
          });
        }
        break;

      case 'SIGNAL_CANDIDATE':
        // Send to peer Tab
        if (payload.targetTabId) {
          browser.tabs.sendMessage(payload.targetTabId, message).catch((e) => {
            console.warn('[Party Stream] Failed to forward SIGNAL_CANDIDATE:', e);
          });
        }
        break;

      case 'UPDATE_WINDOW_SIZE': {
        windowManager.updateWindow(payload.pipId, { size: payload.size });
        sendResponse({ success: true });
        return true;
      }

      case 'UPDATE_WINDOW_POSITION': {
        windowManager.updateWindow(payload.pipId, { position: payload.position });
        sendResponse({ success: true });
        return true;
      }

      case 'UPDATE_PIP_STATE': {
        // Update PiP window state (e.g., corrected region) and broadcast to Receiver
        windowManager.updateWindow(payload.pipId, payload.updates);
        const pipWin = windowManager.getWindows().find((w: PipWindow) => w.id === payload.pipId);
        if (pipWin?.targetTabId) {
          browser.tabs
            .sendMessage(pipWin.targetTabId, {
              type: 'PIP_UPDATED',
              payload: { pipId: payload.pipId, updates: payload.updates },
            })
            .catch((e) => console.warn('[Party Stream] Failed to send PIP_UPDATED:', e));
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

      // ===== Scene Management =====
      case 'SAVE_SCENE':
        (async () => {
          try {
            const { scene } = payload;
            const result = await browser.storage.local.get('scenes');
            const scenes: Scene[] = (result.scenes as Scene[]) || [];
            scenes.push(scene);
            await browser.storage.local.set({ scenes });
            sendResponse({ success: true });
          } catch (e) {
            console.error('[Party Stream] Failed to save scene:', e);
            sendResponse({ success: false, error: String(e) });
          }
        })();
        return true;

      case 'GET_SCENES':
        (async () => {
          try {
            const result = await browser.storage.local.get('scenes');
            sendResponse({ scenes: result.scenes || [] });
          } catch (e) {
            console.error('[Party Stream] Failed to get scenes:', e);
            sendResponse({ scenes: [] });
          }
        })();
        return true;

      case 'DELETE_SCENE':
        (async () => {
          try {
            const result = await browser.storage.local.get('scenes');
            const scenes: Scene[] = (result.scenes as Scene[]) || [];
            const filtered = scenes.filter((s: Scene) => s.id !== payload.sceneId);
            await browser.storage.local.set({ scenes: filtered });
            sendResponse({ success: true });
          } catch (e) {
            console.error('[Party Stream] Failed to delete scene:', e);
            sendResponse({ success: false, error: String(e) });
          }
        })();
        return true;

      case 'UPDATE_SCENE':
        (async () => {
          try {
            const result = await browser.storage.local.get('scenes');
            const scenes: Scene[] = (result.scenes as Scene[]) || [];
            const idx = scenes.findIndex((s: Scene) => s.id === payload.scene.id);
            if (idx !== -1) {
              scenes[idx] = payload.scene;
              await browser.storage.local.set({ scenes });
              sendResponse({ success: true });
            } else {
              sendResponse({ success: false, error: 'Scene not found' });
            }
          } catch (e) {
            console.error('[Party Stream] Failed to update scene:', e);
            sendResponse({ success: false, error: String(e) });
          }
        })();
        return true;

      case 'APPLY_SCENE':
        (async () => {
          try {
            const { scene } = payload as { scene: Scene };
            if (!scene || !scene.sourceStreams || scene.sourceStreams.length === 0) {
              console.error('[Party Stream] Invalid scene data:', JSON.stringify(scene));
              sendResponse({ success: false, error: 'Invalid scene data' });
              return;
            }

            // 1. Prepare Target Tab
            let targetTabId = await findTabByUrl(scene.targetStream.roomUrl);
            if (!targetTabId) {
              const tab = await browser.tabs.create({
                url: scene.targetStream.roomUrl,
                active: true,
              });
              targetTabId = tab.id!;
            } else {
              await browser.tabs.update(targetTabId, { active: true });
            }
            await waitForTabComplete(targetTabId);

            // Small delay to ensure content script is ready
            await new Promise((r) => setTimeout(r, 1000));

            // 2. Prepare Source Tabs
            const sourceTabMap = new Map<string, number>(); // roomId -> tabId
            for (const stream of scene.sourceStreams) {
              // Skip if same as target
              if (stream.roomUrl === scene.targetStream.roomUrl) {
                sourceTabMap.set(stream.roomId, targetTabId);
                continue;
              }

              let sourceTabId = await findTabByUrl(stream.roomUrl);
              if (!sourceTabId) {
                // Create in background
                const tab = await browser.tabs.create({ url: stream.roomUrl, active: false });
                sourceTabId = tab.id!;
              }
              sourceTabMap.set(stream.roomId, sourceTabId);
            }

            // Wait for all source tabs
            const uniqueSourceTabs = Array.from(new Set(sourceTabMap.values()));
            await Promise.all(uniqueSourceTabs.map((id) => waitForTabComplete(id)));

            // Small delay for content scripts
            await new Promise((r) => setTimeout(r, 1000));

            // 3. Get viewport size from target tab
            let viewport = { width: 1920, height: 1080 }; // Default fallback
            try {
              const dims = (await browser.tabs.sendMessage(targetTabId, {
                type: 'GET_VIEWPORT_SIZE',
              })) as { width?: number; height?: number };
              if (dims && dims.width && dims.height) {
                viewport = { width: dims.width, height: dims.height };
              }
            } catch {
              // Ignore viewport fetch errors, use default
              console.warn('[Party Stream] Could not get viewport size, using default');
            }

            // 4. Deploy each stream
            const results: { stream: string; success: boolean; error?: string }[] = [];

            // ok
            for (const stream of scene.sourceStreams) {
              const sourceTabId = sourceTabMap.get(stream.roomId);
              if (!sourceTabId) {
                console.error('[Party Stream] No tab found for roomId:', stream.roomId);
                results.push({ stream: stream.streamerName, success: false, error: 'No tab' });
                continue;
              }

              try {
                // Activate source tab briefly to ensure video is rendered
                // Background tabs don't render video until activated
                await browser.tabs.update(sourceTabId, { active: true });
                await new Promise((r) => setTimeout(r, 3000)); // Wait for video to start

                // Check if platform is supported
                const check = (await browser.tabs.sendMessage(sourceTabId, {
                  type: 'CHECK_PLATFORM',
                })) as { isSupported?: boolean };

                if (!check?.isSupported) {
                  results.push({
                    stream: stream.streamerName,
                    success: false,
                    error: 'Not supported',
                  });
                  continue;
                }

                // Use region directly from scene data (already in correct format)
                const pixelRegion = {
                  x: stream.region.x,
                  y: stream.region.y,
                  width: stream.region.width,
                  height: stream.region.height,
                };

                // Create Pending Capture
                const captureId = `capture-scene-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                const pending: PendingCapture = {
                  id: captureId,
                  sourceTabId,
                  region: pixelRegion,
                  streamerInfo: {
                    platform: stream.platform,
                    roomId: stream.roomId,
                    roomUrl: stream.roomUrl,
                    streamerName: stream.streamerName,
                    avatar: stream.avatar,
                    platformLabel:
                      stream.platform === 'unknown' ? '' : PLATFORM_LABELS[stream.platform],
                  },
                  createdAt: Date.now(),
                  volume: stream.volume,
                };
                pendingCaptures.set(captureId, pending);

                // Deploy using the existing handler
                const deployResult = await handleDeployCapture(captureId, targetTabId);

                if (deployResult.success) {
                  // Update position and size after deployment
                  const pos = fromPercentagePosition(
                    stream.position,
                    viewport.width,
                    viewport.height
                  );

                  // Calculate window size maintaining region aspect ratio
                  // Use the width from saved percentage, but calculate height from stored aspect ratio
                  const savedWidth = Math.round(
                    (parseFloat(stream.size.width) / 100) * viewport.width
                  );
                  const regionAspectRatio = stream.regionAspectRatio || 16 / 9;
                  const calculatedHeight = Math.round(savedWidth / regionAspectRatio);
                  const size = { width: savedWidth, height: calculatedHeight };

                  // Find the newly created window
                  const windows = windowManager.getWindows();
                  const newWindow = windows.find((w: PipWindow) => w.captureId === captureId);
                  if (newWindow) {
                    windowManager.updateWindow(newWindow.id, {
                      position: pos,
                      size: size,
                      volume: stream.volume,
                    });
                    // Notify target tab of the update
                    browser.tabs
                      .sendMessage(targetTabId, {
                        type: 'UPDATE_PIP',
                        payload: {
                          pipId: newWindow.id,
                          updates: {
                            position: pos,
                            size: size,
                            volume: stream.volume,
                          },
                        },
                      })
                      .catch((e) =>
                        console.warn('[Party Stream] Failed to update PIP after deploy:', e)
                      );
                  }
                  results.push({ stream: stream.streamerName, success: true });
                } else {
                  results.push({
                    stream: stream.streamerName,
                    success: false,
                    error: deployResult.error,
                  });
                }

                // Small delay between deployments
                await new Promise((r) => setTimeout(r, 300));
              } catch (e) {
                console.error(`Failed to deploy stream ${stream.streamerName}:`, e);
                results.push({ stream: stream.streamerName, success: false, error: String(e) });
              }
            }

            // ok

            // Switch back to target tab
            await browser.tabs.update(targetTabId, { active: true });

            sendResponse({ success: true, results });
          } catch (e) {
            console.error('[Party Stream] Failed to apply scene:', e);
            sendResponse({ success: false, error: String(e) });
          }
        })();
        return true;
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
        break;
      }
    }

    // Check if there's already an active/deployed window from this source tab
    // If so, close it before creating a new pending capture
    const existingWindows = windowManager
      .getWindows()
      .filter((w: PipWindow) => w.sourceTabId === sourceTabId);
    for (const existingWindow of existingWindows) {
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
    // ok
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

    // Create window record - use volume from pending or default to 0 (muted)
    const initialVolume = pending.volume ?? 0;

    // Calculate window size based on region aspect ratio
    const regionAspectRatio = pending.region.width / pending.region.height;
    const baseWidth = 400; // Base width for PiP window
    const calculatedHeight = Math.round(baseWidth / regionAspectRatio);
    const windowSize = { width: baseWidth, height: calculatedHeight };

    // Get Viewport Size from target tab to calculate grid position
    let viewport = { width: 1920, height: 1080 }; // Default fallback
    try {
      const dims = (await browser.tabs.sendMessage(targetTabId, {
        type: 'GET_VIEWPORT_SIZE',
      })) as { width?: number; height?: number };
      if (dims && dims.width && dims.height) {
        viewport = { width: dims.width, height: dims.height };
      }
    } catch {
      // Ignore viewport fetch errors, use default
      // console.warn('[Party Stream] Could not get viewport size for grid, using default');
    }

    // Calculate Grid Position
    const currentCount = windowManager.getWindowCount();
    const position = windowManager.getGridPosition(currentCount, viewport, windowSize);

    const pipWindow = windowManager.addWindow({
      captureId,
      sourceTabId: pending.sourceTabId,
      targetTabId,
      streamerInfo: pending.streamerInfo,
      region: pending.region,
      position,
      size: windowSize,
      volume: initialVolume,
      isVisible: true,
    });

    if (!pipWindow) {
      return { success: false, error: 'Failed to create window' };
    }

    // Auto-mute source tab to prevent double audio (User will hear audio in PiP).
    // Note: Huya refresh audio can break under browser-mute; refresh logic keeps old audio track to mitigate.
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

    // If this source tab has no other PiP windows, restore mute state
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
      browser.tabs
        .sendMessage(pipWindow.targetTabId, {
          type: 'UPDATE_PIP',
          payload: {
            pipId,
            updates: { volume: pipWindow.volume },
          },
        })
        .catch((e) => console.warn('[Party Stream] Failed to update PIP volume:', e));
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
