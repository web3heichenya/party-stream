import type { InfoCaptureStrategy } from './types';
import type { StreamerInfo } from '@/types';
import { PLATFORM_LABELS } from '@/lib/platforms';

export class TwitchInfoStrategy implements InfoCaptureStrategy {
  platformId = 'twitch' as const;
  platformLabel = PLATFORM_LABELS.twitch;
  hostPatterns = [/twitch\.tv/];

  private roomIdExtractor(url: string): string {
    // https://www.twitch.tv/channelname
    const match = url.match(/twitch\.tv\/([^/?#]+)/);
    return match?.[1] || '';
  }

  private extractName(): string {
    // h1.tw-title
    const element = document.querySelector('h1.tw-title');
    if (element?.textContent?.trim()) {
      return element.textContent.trim();
    }
    return 'Unknown Streamer';
  }

  private extractAvatar(): string | undefined {
    // img.tw-image-avatar
    const img = document.querySelector('img.tw-image-avatar');
    return (img as HTMLImageElement)?.src || undefined;
  }

  private extractCategory(): string | undefined {
    // a[data-a-target="stream-game-link"]
    const element = document.querySelector('a[data-a-target="stream-game-link"]');
    if (element?.textContent?.trim()) {
      return element.textContent.trim();
    }
    return undefined;
  }

  extract(url: string): StreamerInfo | null {
    const isMatch = this.hostPatterns.some((pattern) => pattern.test(url));
    if (!isMatch) return null;

    return {
      platform: this.platformId,
      platformLabel: this.platformLabel,
      roomId: this.roomIdExtractor(url),
      streamerName: this.extractName(),
      roomUrl: url,
      avatar: this.extractAvatar(),
      category: this.extractCategory(),
    };
  }
}
