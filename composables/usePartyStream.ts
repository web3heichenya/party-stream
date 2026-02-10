import { ref, computed } from 'vue';
import type { PipWindow, StreamerInfo, CaptureRegion } from '@/types';
import type { Scene, SceneStream } from '@/types/scene';
import { generateSceneId } from '@/services/scene-manager';

// Pending Capture Type
export interface PendingCapture {
  id: string;
  sourceTabId: number;
  region: CaptureRegion;
  streamerInfo: StreamerInfo;
  createdAt: number;
  volume?: number; // 0 means muted
  tabMuted?: boolean; // Browser-level tab mute state for UI
}

import i18n from '@/entrypoints/popup/i18n';

// Helper to access translation outside of components

const t = (key: string, args?: Record<string, unknown>) => i18n.global.t(key, args || {});

// Global state (Singleton)
const isLoading = ref(true);
const platformStatus = ref<{
  isActive: boolean;
  platform?: string;
  textKey: string;
  textArgs?: Record<string, unknown>;
}>({
  isActive: false,
  textKey: 'app.status.connecting',
});
const pendingCaptures = ref<PendingCapture[]>([]);
const deployedWindows = ref<PipWindow[]>([]);
const currentTabId = ref<number | null>(null);

// Load Pending Captures
async function loadPendingCaptures() {
  try {
    const response = await browser.runtime.sendMessage({ type: 'GET_PENDING_CAPTURES' });
    pendingCaptures.value = response?.captures || [];
  } catch (error) {
    console.error('[Popup] Failed to load pending captures:', error);
  }
}

// Load Deployed Windows
async function loadWindows() {
  try {
    const response = await browser.runtime.sendMessage({ type: 'GET_WINDOWS' });
    deployedWindows.value = response?.windows || [];
  } catch (error) {
    console.error('[Popup] Failed to load windows:', error);
  }
}

// Listen for updates from background
browser.runtime.onMessage.addListener((message) => {
  if (message.type === 'WINDOWS_UPDATED') {
    loadWindows();
  }
});

export function usePartyStream() {
  // Computed Properties
  const allDeployedMuted = computed(() => {
    return deployedWindows.value.length > 0 && deployedWindows.value.every((w) => w.volume === 0);
  });

  const allPendingMuted = computed(() => {
    return (
      pendingCaptures.value.length > 0 && pendingCaptures.value.every((p) => p.tabMuted === true)
    );
  });

  // Computed Status Text for UI
  const statusText = computed(() => {
    return t(platformStatus.value.textKey, platformStatus.value.textArgs);
  });

  // Initialization
  async function init() {
    // Reset state to prevent residue from previous popup sessions
    isLoading.value = true;
    platformStatus.value = { isActive: false, textKey: 'app.status.connecting' };
    pendingCaptures.value = [];
    deployedWindows.value = [];
    currentTabId.value = null;

    try {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        currentTabId.value = tab.id;
        await checkPlatformSupport(tab.id);
        await loadPendingCaptures();
        await loadWindows();
      }
    } finally {
      isLoading.value = false;
    }
  }

  // Platform Detection
  async function checkPlatformSupport(tabId: number) {
    try {
      const response = await browser.tabs.sendMessage(tabId, { type: 'CHECK_PLATFORM' });
      if (response?.isSupported) {
        platformStatus.value = {
          isActive: true,
          platform: response.streamerInfo.platform, // Pass platform ID
          textKey: 'app.status.connected',
          textArgs: { platform: response.streamerInfo.platformLabel },
        };
      } else {
        platformStatus.value = { isActive: false, textKey: 'app.status.unsupported' };
      }
    } catch {
      platformStatus.value = { isActive: false, textKey: 'app.status.error' };
    }
  }

  // Select Region
  async function handleSelectRegion() {
    if (!currentTabId.value) return;
    await browser.tabs.sendMessage(currentTabId.value, { type: 'SHOW_REGION_SELECTOR' });
    window.close();
  }

  // Deploy Capture
  async function handleDeploy(captureId: string) {
    if (!currentTabId.value) return;
    try {
      const response = await browser.runtime.sendMessage({
        type: 'DEPLOY_CAPTURE',
        payload: { captureId, targetTabId: currentTabId.value },
      });
      if (response?.success) {
        await loadPendingCaptures();
        await loadWindows();
        return true;
      } else {
        alert(
          `${t('home.deployFailed') || 'Deploy Failed'}: ${response?.error}\n${t('home.tryRefresh') || 'Please refresh pages.'}`
        );
        return false;
      }
    } catch (e) {
      alert(`${t('home.deployError') || 'Error'}: ${e}`);
      return false;
    }
  }

  // Remove Pending
  async function handleRemovePending(captureId: string) {
    await browser.runtime.sendMessage({
      type: 'REMOVE_PENDING_CAPTURE',
      payload: { captureId },
    });
    await loadPendingCaptures();
  }

  // Toggle Mute (PiP - Deployed)
  async function handleToggleDeployedMute(pipId: string) {
    await browser.runtime.sendMessage({ type: 'TOGGLE_DEPLOYED_MUTE', payload: { pipId } });
    await loadWindows();
  }

  // Toggle Mute (Source Tab - Pending)
  async function handleTogglePendingMute(tabId: number) {
    await browser.runtime.sendMessage({ type: 'TOGGLE_PENDING_MUTE', payload: { tabId } });
    // Refresh to update muted status
    await loadPendingCaptures();
  }

  // Unpin (Revert to pending)
  async function handleUnpin(pipId: string) {
    await browser.runtime.sendMessage({ type: 'RESTORE_PENDING_CAPTURE', payload: { pipId } });
    await loadWindows();
    await loadPendingCaptures();
  }

  // Close Window
  async function handleCloseWindow(pipId: string) {
    await browser.runtime.sendMessage({ type: 'CLOSE_PIP', payload: { pipId } });
    await loadWindows();
  }

  // Toggle All Mute (Deployed)
  async function handleToggleAllDeployedMute() {
    await browser.runtime.sendMessage({
      type: 'SET_ALL_DEPLOYED_MUTE',
      payload: { mute: !allDeployedMuted.value },
    });
    await loadWindows();
  }

  // Toggle All Mute (Pending)
  async function handleToggleAllPendingMute() {
    await browser.runtime.sendMessage({
      type: 'SET_ALL_PENDING_MUTE',
      payload: { mute: !allPendingMuted.value },
    });
    setTimeout(() => loadPendingCaptures(), 200);
  }

  // Remove All Pending
  async function handleRemoveAllPending() {
    if (!confirm(t('actions.confirmRemoveAllPending') || 'Clear all pending?')) return;
    for (const c of pendingCaptures.value) {
      await browser.runtime.sendMessage({
        type: 'REMOVE_PENDING_CAPTURE',
        payload: { captureId: c.id },
      });
    }
    await loadPendingCaptures();
  }

  // Clear All (Deployed)
  async function handleClearAll() {
    if (!confirm(t('actions.confirmClearAll') || 'Close all windows?')) return;
    for (const w of deployedWindows.value) {
      await browser.runtime.sendMessage({ type: 'CLOSE_PIP', payload: { pipId: w.id } });
    }
    await loadWindows();
  }

  // Deploy All Pending
  async function handleDeployAll() {
    if (!currentTabId.value || pendingCaptures.value.length === 0) return;
    // Filter out captures from the current tab (can't deploy to source)
    const deployable = pendingCaptures.value.filter((c) => c.sourceTabId !== currentTabId.value);
    for (const capture of deployable) {
      await browser.runtime.sendMessage({
        type: 'DEPLOY_CAPTURE',
        payload: { captureId: capture.id, targetTabId: currentTabId.value },
      });
    }
    await loadPendingCaptures();
    await loadWindows();
  }

  // Save current layout as a scene
  async function handleSaveScene() {
    if (deployedWindows.value.length === 0) {
      alert(t('scenes.noWindows') || '没有已部署的窗口');
      return;
    }

    const sceneName = prompt(t('scenes.enterName') || '请输入场景名称', 'My Scene');
    if (!sceneName) return;

    try {
      // Get current tab info as target
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return;

      // Get target tab streamer info
      let targetInfo: StreamerInfo | null = null;
      try {
        const resp = await browser.tabs.sendMessage(tab.id, { type: 'CHECK_PLATFORM' });
        if (resp?.isSupported) {
          targetInfo = resp.streamerInfo;
        }
      } catch (e) {
        console.warn('Failed to check platform during save', e);
      }

      // Create scene
      const windows = deployedWindows.value;

      // Note: We store the actual pixel sizes from PipWindow
      // These will be scaled proportionally when applying based on new viewport
      // We use a reference viewport of 1920x1080 for consistent scaling

      const sourceStreams: SceneStream[] = windows.map((w) => ({
        platform: w.streamerInfo.platform,
        roomId: w.streamerInfo.roomId,
        roomUrl: w.streamerInfo.roomUrl,
        streamerName: w.streamerInfo.streamerName,
        avatar: w.streamerInfo.avatar,
        // Store region as-is (already normalized 0-1 or pixel coords depending on source)
        region: {
          x: w.region.x,
          y: w.region.y,
          width: w.region.width,
          height: w.region.height,
        },
        // Store actual pixel aspect ratio from window size to preserve correct proportions
        // Using w.size (pixel dimensions) not w.region (which may be normalized)
        regionAspectRatio: w.size.width / w.size.height,
        // Store pixel positions/sizes as percentages of a reference 1920x1080 viewport
        position: {
          x: `${((w.position.x / 1920) * 100).toFixed(2)}%`,
          y: `${((w.position.y / 1080) * 100).toFixed(2)}%`,
        },
        size: {
          width: `${((w.size.width / 1920) * 100).toFixed(2)}%`,
          height: `${((w.size.height / 1080) * 100).toFixed(2)}%`,
        },
        volume: w.volume,
      }));

      const scene: Scene = {
        version: 1,
        id: generateSceneId(),
        name: sceneName,
        createdAt: Date.now(),
        targetStream: targetInfo
          ? {
              platform: targetInfo.platform,
              roomId: targetInfo.roomId,
              roomUrl: targetInfo.roomUrl,
              streamerName: targetInfo.streamerName,
              avatar: targetInfo.avatar,
              region: { x: 0, y: 0, width: 1, height: 1 },
              regionAspectRatio: 16 / 9, // Default 16:9 for full viewport target
              position: { x: '0%', y: '0%' },
              size: { width: '100%', height: '100%' },
              volume: 100,
            }
          : sourceStreams[0],
        sourceStreams,
      };

      await browser.runtime.sendMessage({
        type: 'SAVE_SCENE',
        payload: { scene },
      });

      alert(t('scenes.saved') || '场景已保存');
    } catch (e) {
      console.error('[Popup] Failed to save scene:', e);
      alert(t('scenes.saveFailed') || '保存失败');
    }
  }

  // Unpin All Active Windows
  async function handleUnpinAll() {
    if (deployedWindows.value.length === 0) return;
    for (const win of deployedWindows.value) {
      await browser.runtime.sendMessage({
        type: 'RESTORE_PENDING_CAPTURE',
        payload: { pipId: win.id },
      });
    }
    await loadWindows();
    await loadPendingCaptures();
  }

  return {
    isLoading,
    platformStatus,
    statusText,
    pendingCaptures,
    deployedWindows,
    currentTabId,
    allDeployedMuted,
    allPendingMuted,
    init,
    checkPlatformSupport,
    loadPendingCaptures,
    loadWindows,
    handleSelectRegion,
    handleDeploy,
    handleRemovePending,
    handleToggleDeployedMute,
    handleTogglePendingMute,
    handleUnpin,
    handleCloseWindow,
    handleToggleAllDeployedMute,
    handleToggleAllPendingMute,
    handleRemoveAllPending,
    handleClearAll,
    handleDeployAll,
    handleUnpinAll,
    handleSaveScene,
  };
}
