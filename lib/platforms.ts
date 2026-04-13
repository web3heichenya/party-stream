/**
 * Supported Streaming Platforms Configuration
 * Single source of truth for all platform-related constants
 */

/**
 * Platform URL patterns for content script matching and host permissions
 * Format: Chrome extension match patterns (https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns)
 */
export const SUPPORTED_PLATFORM_PATTERNS = [
  '*://*.bilibili.com/*',
  '*://*.douyu.com/*',
  '*://*.huya.com/*',
  '*://*.douyin.com/*',
  '*://*.tiktok.com/*',
  '*://*.twitch.tv/*',
  '*://*.youtube.com/*',
] as const;

/**
 * Platform identifiers used internally
 */
export type PlatformId =
  | 'bilibili'
  | 'douyu'
  | 'huya'
  | 'douyin'
  | 'tiktok'
  | 'twitch'
  | 'youtube'
  | 'unknown';

/**
 * Platform display labels (Chinese)
 */
export const PLATFORM_LABELS: Record<Exclude<PlatformId, 'unknown'>, string> = {
  bilibili: 'B站',
  douyu: '斗鱼',
  huya: '虎牙',
  douyin: '抖音',
  tiktok: 'TikTok',
  twitch: 'Twitch',
  youtube: 'YouTube',
};
