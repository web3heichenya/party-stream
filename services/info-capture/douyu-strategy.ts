import type { InfoCaptureStrategy } from './types';
import type { StreamerInfo } from '@/types';
import { PLATFORM_LABELS } from '@/lib/platforms';

export class DouyuInfoStrategy implements InfoCaptureStrategy {
  platformId = 'douyu' as const;
  platformLabel = PLATFORM_LABELS.douyu;
  hostPatterns = [/www\.douyu\.com/, /douyu\.com/];

  private roomIdExtractor(url: string): string {
    const match = url.match(/douyu\.com\/(\d+)/);
    return match?.[1] || '';
  }

  private extractName(): string {
    const selectors = [
      '[class^="anchorName"]',
      '.Title-anchorName',
      '.Title-header .Title-anchorName',
      '.layout-Player-title h1',
    ];
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      if (element?.textContent?.trim()) {
        return element.textContent.trim();
      }
    }
    return '未知主播';
  }

  private extractAvatar(): string | undefined {
    // .anchorAvatar__hzM-o img.avatarPic__fJ5O9 (src)
    const img =
      document.querySelector('.anchorAvatar__hzM-o img.avatarPic__fJ5O9') ||
      document.querySelector('.Title-mask img');
    return (img as HTMLImageElement)?.src || undefined;
  }

  private extractCategory(): string | undefined {
    return document.querySelector('a.label__3Yn47')?.textContent?.trim() || undefined;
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
