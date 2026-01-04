/**
 * Platform Detector
 * Detect current page platform and extract streamer info
 */

import type { StreamerInfo } from '@/types';
import type { InfoCaptureStrategy } from './types';
import { BilibiliInfoStrategy } from './bilibili-strategy';
import { DouyuInfoStrategy } from './douyu-strategy';
import { HuyaInfoStrategy } from './huya-strategy';

// Re-export for backward compatibility
export type { StreamerInfo };

const strategies: InfoCaptureStrategy[] = [
  new BilibiliInfoStrategy(),
  new DouyuInfoStrategy(),
  new HuyaInfoStrategy(),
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
    platformLabel: '未知平台',
    roomId: '',
    streamerName: '未知主播',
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
