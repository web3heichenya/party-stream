import type { InfoCaptureStrategy } from './types';
import type { StreamerInfo } from '@/types';
import { PLATFORM_LABELS } from '@/lib/platforms';

export class HuyaInfoStrategy implements InfoCaptureStrategy {
  platformId = 'huya' as const;
  platformLabel = PLATFORM_LABELS.huya;
  hostPatterns = [/www\.huya\.com/, /huya\.com/];

  private roomIdExtractor(url: string): string {
    const match = url.match(/huya\.com\/(\w+)/);
    return match?.[1] || '';
  }

  private extractName(): string {
    const selectors = ['.host-name', '#J_roomHeader .host-name', '.room-head-info .host-name'];
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      if (element?.textContent?.trim()) {
        return element.textContent.trim();
      }
    }
    return '未知主播';
  }

  private extractAvatar(): string | undefined {
    const selectors = ['#avatar-img', '.host-pic img'];

    for (const selector of selectors) {
      const img = document.querySelector(selector) as HTMLImageElement | null;
      if (img?.src) {
        return img.src;
      }
    }

    return undefined;
  }

  private extractCategory(): string | undefined {
    // #J_hostChannel a:last-child (Usually the game name)
    const container = document.querySelector('#J_hostChannel');
    if (container) {
      const links = container.querySelectorAll('a');
      if (links.length > 0) {
        return links[links.length - 1].textContent?.trim();
      }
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
