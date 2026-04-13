import type { InfoCaptureStrategy } from './types';
import type { StreamerInfo } from '@/types';
import { PLATFORM_LABELS } from '@/lib/platforms';

export class BilibiliInfoStrategy implements InfoCaptureStrategy {
  platformId = 'bilibili' as const;
  platformLabel = PLATFORM_LABELS.bilibili;
  hostPatterns = [/live\.bilibili\.com/];

  private roomIdExtractor(url: string): string {
    const match = url.match(/live\.bilibili\.com\/(\d+)/);
    return match?.[1] || '';
  }

  private extractName(): string {
    const selectors = [
      '.room-owner-username',
      '.live-skin-main-text',
      '.master-name',
      '#head-info-vm .room-owner-username',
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
    // <div class="blive-avatar-face" style="... background-image: url(...) ...">
    const el = document.querySelector('.blive-avatar-face') as HTMLElement;
    if (el?.style.backgroundImage) {
      const match = el.style.backgroundImage.match(/url\(["']?(.+?)["']?\)/);
      if (match) return match[1];
    }
    return undefined;
  }

  private extractCategory(): string | undefined {
    return document.querySelector('.live-area .area-link')?.textContent?.trim() || undefined;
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
