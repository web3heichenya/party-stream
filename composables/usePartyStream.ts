import { ref, computed } from 'vue';
import type { PipWindow, StreamerInfo, CaptureRegion } from '@/types';

// Pending Capture Type
export interface PendingCapture {
  id: string;
  sourceTabId: number;
  region: CaptureRegion;
  streamerInfo: StreamerInfo;
  createdAt: number;
  isMuted?: boolean; // Added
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
    return deployedWindows.value.length > 0 && deployedWindows.value.every((w) => w.isMuted);
  });

  const allPendingMuted = computed(() => {
    return pendingCaptures.value.length > 0 && pendingCaptures.value.every((p) => p.isMuted);
  });

  // Computed Status Text for UI
  const statusText = computed(() => {
    return t(platformStatus.value.textKey, platformStatus.value.textArgs);
  });

  // Initialization
  async function init() {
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
      payload: { isMuted: !allDeployedMuted.value },
    });
    await loadWindows();
  }

  // Toggle All Mute (Pending)
  async function handleToggleAllPendingMute() {
    await browser.runtime.sendMessage({
      type: 'SET_ALL_PENDING_MUTE',
      payload: { isMuted: !allPendingMuted.value },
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
  };
}
