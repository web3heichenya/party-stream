/**
 * Party Stream - Background Service Worker
 * Manage tab communication and capture state
 */

import { windowManager } from '@/services/window-manager';
import type { PipWindow, CaptureRegion, StreamerInfo } from '@/types';
import type { Scene } from '@/types/scene';
import { fromPercentagePosition } from '@/services/scene-manager';
import { PLATFORM_LABELS } from '@/lib/platforms';
import type { PendingCapture } from '@/types/runtime';
import {
  createEmptyRuntimeState,
  loadRuntimeState,
  reconcileRuntimeState,
  saveRuntimeState,
} from '@/services/runtime-state';
import { findTabByUrl, waitForTabComplete, waitForTabMessageReady } from '@/services/tab-helpers';

const pendingCaptures = new Map<string, PendingCapture>();
let hydratingRuntimeState = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let broadcastTimer: ReturnType<typeof setTimeout> | null = null;

interface SceneApplyTransaction {
  createdTabIds: Set<number>;
  deployedPipIds: Set<string>;
  pendingCaptureIds: Set<string>;
}

function createSceneApplyTransaction(): SceneApplyTransaction {
  return {
    createdTabIds: new Set<number>(),
    deployedPipIds: new Set<string>(),
    pendingCaptureIds: new Set<string>(),
  };
}

function isSameCaptureSource(
  sourceTabId: number,
  sourceElementId: string | undefined,
  candidate: { sourceTabId: number; sourceElementId?: string }
) {
  return (
    candidate.sourceTabId === sourceTabId &&
    (candidate.sourceElementId ?? null) === (sourceElementId ?? null)
  );
}

function scheduleRuntimeStatePersist() {
  if (hydratingRuntimeState) return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void persistRuntimeState();
  }, 60);
}

function scheduleRuntimeStateBroadcast() {
  if (broadcastTimer) clearTimeout(broadcastTimer);
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    browser.runtime.sendMessage({ type: 'RUNTIME_STATE_UPDATED' }).catch(() => {
      // Popup may be closed.
    });
  }, 30);
}

async function persistRuntimeState() {
  await saveRuntimeState({
    version: 1,
    updatedAt: Date.now(),
    pendingCaptures: Array.from(pendingCaptures.values()),
    windows: windowManager.getWindows(),
  });
}

async function initializeRuntimeState() {
  hydratingRuntimeState = true;
  try {
    const snapshot = await reconcileRuntimeState(await loadRuntimeState());
    pendingCaptures.clear();
    snapshot.pendingCaptures.forEach((capture) => pendingCaptures.set(capture.id, capture));
    windowManager.fromJSON(snapshot.windows);

    if (snapshot.pendingCaptures.length > 0 || snapshot.windows.length > 0) {
      await saveRuntimeState(snapshot);
    } else {
      await saveRuntimeState(createEmptyRuntimeState());
    }
  } finally {
    hydratingRuntimeState = false;
  }
}

export default defineBackground(() => {
  // Keep startup quiet in production; logs should be actionable.
  const runtimeReady = initializeRuntimeState();

  windowManager.subscribe(() => {
    scheduleRuntimeStatePersist();
    scheduleRuntimeStateBroadcast();
  });

  // ===== Message Handling =====

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const { type, payload } = message;
    const runWhenReady = (handler: () => void | Promise<void>) => {
      runtimeReady
        .then(async () => {
          await handler();
        })
        .catch((error) => {
          console.error('[Party Stream] Background handler failed:', error);
          sendResponse({ success: false, error: String(error) });
        });
    };

    switch (type) {
      case 'REGION_SELECTED':
        runWhenReady(() => {
          handleRegionSelected(payload, sender.tab?.id);
          sendResponse({ success: true });
        });
        return true;

      case 'GET_PENDING_CAPTURES':
        runWhenReady(async () => {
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
        });
        return true;

      case 'GET_QUICK_ACTION_STATE':
        runWhenReady(async () => {
          const currentTabId = sender.tab?.id;
          const deployableCount = currentTabId
            ? Array.from(pendingCaptures.values()).filter(
                (capture) => capture.sourceTabId !== currentTabId
              ).length
            : 0;
          sendResponse({ deployableCount });
        });
        return true;

      case 'TOGGLE_PENDING_MUTE':
        runWhenReady(async () => {
          try {
            const tab = await browser.tabs.get(payload.tabId);
            const currentMuted = tab.mutedInfo?.muted || false;
            await browser.tabs.update(payload.tabId, { muted: !currentMuted });
            scheduleRuntimeStateBroadcast();
            sendResponse({ success: true });
          } catch (e) {
            console.error('[Party Stream] Failed to toggle tab mute:', e);
            sendResponse({ success: false, error: String(e) });
          }
        });
        return true;

      case 'DEPLOY_CAPTURE':
        runWhenReady(async () => {
          const result = await handleDeployCapture(payload.captureId, payload.targetTabId);
          sendResponse(result);
        });
        return true;

      case 'CREATE_PENDING_CAPTURE':
        runWhenReady(async () => {
          const result = await createPendingCapture(payload, sender.tab?.id);
          sendResponse(result);
        });
        return true;

      case 'DEPLOY_ALL_PENDING_TO_CURRENT_TAB':
        runWhenReady(async () => {
          const targetTabId = sender.tab?.id;
          if (!targetTabId) {
            sendResponse({ success: false, error: 'Target tab missing' });
            return;
          }

          const deployable = Array.from(pendingCaptures.values()).filter(
            (capture) => capture.sourceTabId !== targetTabId
          );

          const results = [];
          for (const capture of deployable) {
            const result = await handleDeployCapture(capture.id, targetTabId);
            results.push({ captureId: capture.id, ...result });
          }

          sendResponse({
            success: results.every((item) => item.success),
            deployedCount: results.filter((item) => item.success).length,
            results,
          });
        });
        return true;

      case 'REMOVE_PENDING_CAPTURE':
        runWhenReady(() => {
          pendingCaptures.delete(payload.captureId);
          scheduleRuntimeStatePersist();
          scheduleRuntimeStateBroadcast();
          sendResponse({ success: true });
        });
        return true;

      case 'CLOSE_PIP':
        runWhenReady(async () => {
          await handleClosePip(payload.pipId);
          sendResponse({ success: true });
        });
        return true;

      case 'UPDATE_VOLUME': {
        runWhenReady(() => {
          const pipWin = windowManager.getWindows().find((w: PipWindow) => w.id === payload.pipId);
          if (pipWin) {
            windowManager.updateWindow(payload.pipId, { volume: payload.volume });
            browser.tabs
              .sendMessage(pipWin.targetTabId, {
                type: 'UPDATE_PIP',
                payload: { pipId: payload.pipId, updates: { volume: payload.volume } },
              })
              .catch((e) => console.warn('[Party Stream] Failed to update PIP:', e));
            scheduleRuntimeStateBroadcast();
          }
          sendResponse({ success: true });
        });
        return true;
      }

      case 'TOGGLE_DEPLOYED_MUTE':
        runWhenReady(() => {
          handleToggleMute(payload.pipId);
          sendResponse({ success: true });
        });
        return true;

      case 'RESTORE_PENDING_CAPTURE':
        runWhenReady(async () => {
          await handleRestorePendingCapture(payload.pipId);
          sendResponse({ success: true });
        });
        return true;

      case 'GET_WINDOWS':
        runWhenReady(() => {
          sendResponse({ windows: windowManager.getWindows() });
        });
        return true;

      case 'SET_ALL_DEPLOYED_MUTE': {
        runWhenReady(() => {
          const targetVolume = payload.mute ? 0 : 100;
          const allWindows = windowManager.getWindows();
          allWindows.forEach((w) => {
            windowManager.updateWindow(w.id, { volume: targetVolume });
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
        });
        return true;
      }

      case 'SET_ALL_PENDING_MUTE': {
        runWhenReady(() => {
          const pendingMuted =
            typeof payload.mute === 'boolean'
              ? payload.mute
              : typeof payload.isMuted === 'boolean'
                ? payload.isMuted
                : false;
          pendingCaptures.forEach((p) => {
            browser.tabs.update(p.sourceTabId, { muted: pendingMuted }).catch((err) => {
              console.warn(`[Party Stream] Failed to mute pending tab ${p.sourceTabId}:`, err);
            });
          });
          scheduleRuntimeStateBroadcast();
          sendResponse({ success: true });
        });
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
        runWhenReady(() => {
          windowManager.updateWindow(payload.pipId, { size: payload.size });
          sendResponse({ success: true });
        });
        return true;
      }

      case 'UPDATE_WINDOW_POSITION': {
        runWhenReady(() => {
          windowManager.updateWindow(payload.pipId, { position: payload.position });
          sendResponse({ success: true });
        });
        return true;
      }

      case 'UPDATE_PIP_STATE': {
        runWhenReady(() => {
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
          sendResponse({ success: true });
        });
        return true;
      }

      case 'REFRESH_STREAM': {
        runWhenReady(() => {
          const pipWindow = windowManager
            .getWindows()
            .find((w: PipWindow) => w.id === payload.pipId);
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
          sendResponse({ success: true });
        });
        return true;
      }

      // ===== Scene Management =====
      case 'SAVE_SCENE':
        runWhenReady(async () => {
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
        });
        return true;

      case 'GET_SCENES':
        runWhenReady(async () => {
          try {
            const result = await browser.storage.local.get('scenes');
            sendResponse({ scenes: result.scenes || [] });
          } catch (e) {
            console.error('[Party Stream] Failed to get scenes:', e);
            sendResponse({ scenes: [] });
          }
        });
        return true;

      case 'DELETE_SCENE':
        runWhenReady(async () => {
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
        });
        return true;

      case 'UPDATE_SCENE':
        runWhenReady(async () => {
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
        });
        return true;

      case 'APPLY_SCENE':
        runWhenReady(async () => {
          let transaction: SceneApplyTransaction | null = null;
          try {
            const { scene } = payload as { scene: Scene };
            if (!scene || !scene.sourceStreams || scene.sourceStreams.length === 0) {
              console.error('[Party Stream] Invalid scene data:', JSON.stringify(scene));
              sendResponse({ success: false, error: 'Invalid scene data' });
              return;
            }

            transaction = createSceneApplyTransaction();

            let targetTabId = await findTabByUrl(scene.targetStream.roomUrl);
            if (!targetTabId) {
              const tab = await browser.tabs.create({
                url: scene.targetStream.roomUrl,
                active: true,
              });
              targetTabId = tab.id!;
              transaction.createdTabIds.add(targetTabId);
            } else {
              await browser.tabs.update(targetTabId, { active: true });
            }
            await waitForTabComplete(targetTabId);
            const targetReady = await waitForTabMessageReady(targetTabId, {
              type: 'GET_VIEWPORT_SIZE',
            });
            if (!targetReady) {
              throw new Error('Target tab content script not ready');
            }

            const sourceTabMap = new Map<string, number>();
            for (const stream of scene.sourceStreams) {
              if (stream.roomUrl === scene.targetStream.roomUrl) {
                sourceTabMap.set(stream.roomId, targetTabId);
                continue;
              }

              let sourceTabId = await findTabByUrl(stream.roomUrl);
              if (!sourceTabId) {
                const tab = await browser.tabs.create({ url: stream.roomUrl, active: false });
                sourceTabId = tab.id!;
                transaction.createdTabIds.add(sourceTabId);
              }
              sourceTabMap.set(stream.roomId, sourceTabId);
            }

            const uniqueSourceTabs = Array.from(new Set(sourceTabMap.values()));
            await Promise.all(uniqueSourceTabs.map((id) => waitForTabComplete(id)));
            const sourceReadyStates = await Promise.all(
              uniqueSourceTabs.map((id) =>
                waitForTabMessageReady(id, {
                  type: 'CHECK_PLATFORM',
                })
              )
            );
            if (sourceReadyStates.some((ready) => !ready)) {
              throw new Error('One or more source tabs are not ready');
            }

            let viewport = { width: 1920, height: 1080 };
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

            const results: { stream: string; success: boolean; error?: string }[] = [];

            for (const stream of scene.sourceStreams) {
              const sourceTabId = sourceTabMap.get(stream.roomId);
              if (!sourceTabId) {
                console.error('[Party Stream] No tab found for roomId:', stream.roomId);
                results.push({ stream: stream.streamerName, success: false, error: 'No tab' });
                await rollbackSceneApply(transaction);
                sendResponse({
                  success: false,
                  error: `Scene apply rolled back after failure on ${stream.streamerName}`,
                  results,
                  rolledBack: true,
                });
                return;
              }

              try {
                await browser.tabs.update(sourceTabId, { active: true });
                await new Promise((r) => setTimeout(r, 1200));

                const check = (await browser.tabs.sendMessage(sourceTabId, {
                  type: 'CHECK_PLATFORM',
                })) as { isSupported?: boolean };

                if (!check?.isSupported) {
                  results.push({
                    stream: stream.streamerName,
                    success: false,
                    error: 'Not supported',
                  });
                  throw new Error(`Platform unsupported for ${stream.streamerName}`);
                }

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
                transaction.pendingCaptureIds.add(captureId);
                scheduleRuntimeStatePersist();
                scheduleRuntimeStateBroadcast();

                const deployResult = await handleDeployCapture(captureId, targetTabId);

                if (deployResult.success) {
                  transaction.pendingCaptureIds.delete(captureId);
                  if (deployResult.pipId) {
                    transaction.deployedPipIds.add(deployResult.pipId);
                  }
                  const pos = fromPercentagePosition(
                    stream.position,
                    viewport.width,
                    viewport.height
                  );

                  const savedWidth = Math.round(
                    (parseFloat(stream.size.width) / 100) * viewport.width
                  );
                  const regionAspectRatio = stream.regionAspectRatio || 16 / 9;
                  const calculatedHeight = Math.round(savedWidth / regionAspectRatio);
                  const size = { width: savedWidth, height: calculatedHeight };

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
                  throw new Error(deployResult.error || `Failed to deploy ${stream.streamerName}`);
                }

                await new Promise((r) => setTimeout(r, 300));
              } catch (e) {
                console.error(`Failed to deploy stream ${stream.streamerName}:`, e);
                const lastResult = results[results.length - 1];
                if (
                  !lastResult ||
                  lastResult.stream !== stream.streamerName ||
                  lastResult.success
                ) {
                  results.push({ stream: stream.streamerName, success: false, error: String(e) });
                }
                await rollbackSceneApply(transaction);
                sendResponse({
                  success: false,
                  error: `Scene apply rolled back after failure on ${stream.streamerName}`,
                  results,
                  rolledBack: true,
                });
                return;
              }
            }

            await browser.tabs.update(targetTabId, { active: true });

            sendResponse({ success: true, results });
          } catch (e) {
            console.error('[Party Stream] Failed to apply scene:', e);
            if (transaction) {
              await rollbackSceneApply(transaction);
            }
            sendResponse({ success: false, error: String(e) });
          }
        });
        return true;
    }
  });

  // ===== Handler Functions =====

  async function rollbackSceneApply(transaction: SceneApplyTransaction) {
    for (const captureId of transaction.pendingCaptureIds) {
      pendingCaptures.delete(captureId);
    }

    for (const pipId of Array.from(transaction.deployedPipIds).reverse()) {
      await handleClosePip(pipId);
    }

    for (const tabId of transaction.createdTabIds) {
      try {
        await browser.tabs.remove(tabId);
      } catch {
        // Ignore tabs already closed by the user or rollback side effects.
      }
    }

    scheduleRuntimeStatePersist();
    scheduleRuntimeStateBroadcast();
  }

  async function createPendingCapture(
    payload: {
      region: CaptureRegion;
      streamerInfo: StreamerInfo;
      sourceElementId?: string;
      sourceAspectRatio?: number;
      volume?: number;
    },
    sourceTabId?: number
  ) {
    if (!sourceTabId) {
      return { success: false, error: 'Source tab missing' };
    }

    for (const [existingId, existingCapture] of pendingCaptures) {
      if (isSameCaptureSource(sourceTabId, payload.sourceElementId, existingCapture)) {
        pendingCaptures.delete(existingId);
      }
    }

    const existingWindows = windowManager
      .getWindows()
      .filter((w: PipWindow) => isSameCaptureSource(sourceTabId, payload.sourceElementId, w));
    for (const existingWindow of existingWindows) {
      await handleClosePip(existingWindow.id);
    }

    const captureId = `capture-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const pendingCapture: PendingCapture = {
      id: captureId,
      sourceTabId,
      sourceElementId: payload.sourceElementId,
      sourceAspectRatio: payload.sourceAspectRatio,
      region: payload.region,
      streamerInfo: payload.streamerInfo,
      createdAt: Date.now(),
      volume: payload.volume,
    };

    pendingCaptures.set(captureId, pendingCapture);
    scheduleRuntimeStatePersist();
    scheduleRuntimeStateBroadcast();
    return { success: true, captureId };
  }

  async function handleRegionSelected(
    payload: { region: CaptureRegion; streamerInfo: StreamerInfo },
    sourceTabId?: number
  ) {
    await createPendingCapture(payload, sourceTabId);
  }

  async function handleDeployCapture(
    captureId: string,
    targetTabId?: number,
    options?: { allowSameTabTarget?: boolean }
  ) {
    if (!targetTabId) {
      return { success: false, error: 'Target invalid' };
    }

    const pending = pendingCaptures.get(captureId);
    if (!pending) {
      return { success: false, error: 'Capture not found' };
    }

    const isSameTabDeployment = targetTabId === pending.sourceTabId;
    if (isSameTabDeployment && !options?.allowSameTabTarget) {
      return { success: false, error: 'Cannot deploy to source tab' };
    }

    if (!windowManager.canAddWindow()) {
      return { success: false, error: 'Max windows reached' };
    }

    // Create window record - use volume from pending or default to 0 (muted)
    const initialVolume = pending.volume ?? 0;

    // Calculate window size based on region aspect ratio
    const regionAspectRatio =
      pending.sourceAspectRatio && pending.sourceAspectRatio > 0
        ? pending.sourceAspectRatio
        : pending.region.width / pending.region.height;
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

    let sourceTabMutedBeforeDeploy = false;
    try {
      const sourceTab = await browser.tabs.get(pending.sourceTabId);
      sourceTabMutedBeforeDeploy = sourceTab.mutedInfo?.muted ?? false;
    } catch {
      // Keep default if the tab disappears between selection and deploy.
    }

    const pipWindow = windowManager.addWindow({
      captureId,
      sourceTabId: pending.sourceTabId,
      targetTabId,
      sourceTabMutedBeforeDeploy,
      sourceElementId: pending.sourceElementId,
      sourceAspectRatio: pending.sourceAspectRatio,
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
    if (!isSameTabDeployment) {
      browser.tabs.update(pending.sourceTabId, { muted: true }).catch((e) => {
        console.warn('[Party Stream] Failed to auto-mute source tab:', e);
      });
    }

    // 1. Notify source tab to start streaming (WebRTC Offer)
    try {
      await browser.tabs.sendMessage(pending.sourceTabId, {
        type: 'REQUEST_STREAM',
        payload: {
          targetTabId,
          captureId,
          region: pending.region,
          pipId: pipWindow.id,
          sourceElementId: pending.sourceElementId,
        },
      });
    } catch (error) {
      console.error('[Party Stream] Cannot connect to source tab:', error);
      windowManager.removeWindow(pipWindow.id);
      browser.tabs
        .update(pending.sourceTabId, { muted: sourceTabMutedBeforeDeploy })
        .catch(() => {});
      return { success: false, error: 'Cannot connect to source tab (refresh maybe?)' };
    }

    // Remove pending state after successful stream request
    pendingCaptures.delete(captureId);
    scheduleRuntimeStatePersist();
    scheduleRuntimeStateBroadcast();

    // 2. Notify target tab to prepare for reception (PREPARE_PIP_RECEIVER)
    try {
      await browser.tabs.sendMessage(targetTabId, {
        type: 'PREPARE_PIP_RECEIVER',
        payload: {
          window: pipWindow,
          captureId,
        },
      });
      scheduleRuntimeStatePersist();
      scheduleRuntimeStateBroadcast();
      return { success: true, pipId: pipWindow.id };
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
        scheduleRuntimeStatePersist();
        scheduleRuntimeStateBroadcast();
        return { success: true, pipId: pipWindow.id };
      } catch (injectError) {
        console.error('[Party Stream] Injection failed:', injectError);
        // Complete failure, rollback
        pendingCaptures.set(captureId, pending);
        windowManager.removeWindow(pipWindow.id);
        browser.tabs
          .update(pending.sourceTabId, { muted: sourceTabMutedBeforeDeploy })
          .catch(() => {});
        scheduleRuntimeStatePersist();
        scheduleRuntimeStateBroadcast();
        return { success: false, error: 'Cannot connect to target tab' };
      }
    }
  }

  async function handleClosePip(pipId: string) {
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
    if (sourceTabId && sourceTabId !== targetTabId) {
      const remaining = windowManager.getWindows().filter((w) => w.sourceTabId === sourceTabId);
      if (remaining.length === 0) {
        browser.tabs
          .update(sourceTabId, { muted: pipWindow?.sourceTabMutedBeforeDeploy ?? false })
          .catch(() => {});
      }
    }

    if (targetTabId) {
      await broadcastWindowsUpdate(targetTabId);
    }

    scheduleRuntimeStatePersist();
    scheduleRuntimeStateBroadcast();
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

  async function handleRestorePendingCapture(pipId: string) {
    const windows = windowManager.getWindows();
    const pipWindow = windows.find((w: PipWindow) => w.id === pipId);

    if (pipWindow) {
      for (const [existingId, existingCapture] of pendingCaptures) {
        if (
          isSameCaptureSource(pipWindow.sourceTabId, pipWindow.sourceElementId, existingCapture)
        ) {
          pendingCaptures.delete(existingId);
        }
      }

      const captureId = `capture-restored-${Date.now()}`;
      const pendingCapture: PendingCapture = {
        id: captureId,
        sourceTabId: pipWindow.sourceTabId,
        sourceElementId: pipWindow.sourceElementId,
        sourceAspectRatio: pipWindow.sourceAspectRatio,
        region: pipWindow.region,
        streamerInfo: pipWindow.streamerInfo,
        createdAt: Date.now(),
        volume: pipWindow.volume,
      };

      pendingCaptures.set(captureId, pendingCapture);

      // Close the window after restoring to pending
      await handleClosePip(pipId);
      scheduleRuntimeStatePersist();
      scheduleRuntimeStateBroadcast();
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
        void handleClosePip(w.id);
      }
    });

    scheduleRuntimeStatePersist();
    scheduleRuntimeStateBroadcast();
  });
});
