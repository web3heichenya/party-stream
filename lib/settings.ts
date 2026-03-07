export const VIDEO_QUICK_ACTIONS_STORAGE_KEY = 'enableVideoQuickActions';
export const DEFAULT_VIDEO_QUICK_ACTIONS_ENABLED = true;

export async function getVideoQuickActionsEnabled(): Promise<boolean> {
  try {
    const result = await browser.storage.local.get(VIDEO_QUICK_ACTIONS_STORAGE_KEY);
    const value = result[VIDEO_QUICK_ACTIONS_STORAGE_KEY];
    return typeof value === 'boolean' ? value : DEFAULT_VIDEO_QUICK_ACTIONS_ENABLED;
  } catch {
    return DEFAULT_VIDEO_QUICK_ACTIONS_ENABLED;
  }
}
