/**
 * Platform Detector
 * Detect current page platform and extract streamer info
 */

import type { StreamerInfo } from '@/types';
import type { InfoCaptureStrategy } from './types';
import { BilibiliInfoStrategy } from './bilibili-strategy';
import { DouyuInfoStrategy } from './douyu-strategy';
import { HuyaInfoStrategy } from './huya-strategy';

import { DouyinInfoStrategy } from './douyin-strategy';
import { TiktokInfoStrategy } from './tiktok-strategy';
import { TwitchInfoStrategy } from './twitch-strategy';
import { YouTubeInfoStrategy } from './youtube-strategy';

// Re-export for backward compatibility
export type { StreamerInfo };

const strategies: InfoCaptureStrategy[] = [
  new BilibiliInfoStrategy(),
  new DouyuInfoStrategy(),
  new HuyaInfoStrategy(),
  new DouyinInfoStrategy(),
  new TiktokInfoStrategy(),
  new TwitchInfoStrategy(),
  new YouTubeInfoStrategy(),
];

/**
 * Detect platform and extract info from current page
 */
export function getStreamerInfo(url: string = window.location.href): StreamerInfo {
  for (const strategy of strategies) {
    const info = strategy.extract(url);
    if (info) {
      return info;
    }
  }

  return {
    platform: 'unknown',
    platformLabel: 'Unknown Platform',
    roomId: '',
    streamerName: 'Unknown Streamer',
    roomUrl: url,
  };
}

/**
 * Check platform configuration (Deprecated: Use getStreamerInfo directy or strategies if needed)
 * Kept to avoid breaking imports but simplified.
 */

/**
 * Check if current page is a supported streaming platform
 */
export function isSupportedPlatform(url: string = window.location.href): boolean {
  return strategies.some((strategy) => strategy.hostPatterns.some((pattern) => pattern.test(url)));
}
