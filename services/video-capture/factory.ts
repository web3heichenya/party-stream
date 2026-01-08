import type { VideoCaptureStrategy } from '@/types';
import { HuyaStrategy } from './huya-strategy';
import { BilibiliStrategy } from './bilibili-strategy';
import { DouyuStrategy } from './douyu-strategy';
import { GenericStrategy } from './generic-strategy';
import { DouyinStrategy } from './douyin-strategy';
import { TiktokStrategy } from './tiktok-strategy';
import { TwitchStrategy } from './twitch-strategy';
import { YouTubeStrategy } from './youtube-strategy';
import { getStreamerInfo } from '@/services/info-capture/factory';

export class VideoCaptureStrategyFactory {
  private static strategies: Map<string, VideoCaptureStrategy> = new Map();

  static getStrategy(url: string): VideoCaptureStrategy {
    const info = getStreamerInfo(url);
    const platformId = info.platform || 'unknown';

    if (!this.strategies.has(platformId)) {
      switch (platformId) {
        case 'huya':
          this.strategies.set(platformId, new HuyaStrategy());
          break;
        case 'bilibili':
          this.strategies.set(platformId, new BilibiliStrategy());
          break;
        case 'douyu':
          this.strategies.set(platformId, new DouyuStrategy());
          break;
        case 'douyin':
          this.strategies.set(platformId, new DouyinStrategy());
          break;
        case 'tiktok':
          this.strategies.set(platformId, new TiktokStrategy());
          break;
        case 'twitch':
          this.strategies.set(platformId, new TwitchStrategy());
          break;
        case 'youtube':
          this.strategies.set(platformId, new YouTubeStrategy());
          break;
        default:
          this.strategies.set(platformId, new GenericStrategy());
          break;
      }
    }

    return this.strategies.get(platformId)!;
  }
}
