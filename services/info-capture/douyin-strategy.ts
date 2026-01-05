import type { InfoCaptureStrategy } from './types';
import type { StreamerInfo } from '@/types';
import { PLATFORM_LABELS } from '@/lib/platforms';

export class DouyinInfoStrategy implements InfoCaptureStrategy {
  platformId = 'douyin' as const;
  platformLabel = PLATFORM_LABELS.douyin;
  hostPatterns = [/live\.douyin\.com/, /douyin\.com/];

  private roomIdExtractor(url: string): string {
    // Attempt to grab from URL path for live.douyin.com/12345
    const match = url.match(/live\.douyin\.com\/(\d+)/);
    if (match) return match[1];

    // Fallback: Check if we are on a user page which might not be a direct room ID
    // But usually for the extension to work, we are on a viewing page.
    return '';
  }

  private extractName(): string {
    const element = document.querySelector('[data-e2e="live-room-nickname"]');
    if (element) {
      // Only get direct text nodes, excluding nested elements like badge divs
      const textNodes = Array.from(element.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent?.trim())
        .filter(Boolean);
      if (textNodes.length > 0) {
        return textNodes.join('');
      }
    }
    // Fallback if needed, maybe title
    return '未知主播';
  }

  private extractAvatar(): string | undefined {
    // data-e2e="live-avatar" contains the img
    const container = document.querySelector('[data-e2e="live-avatar"]');
    if (container) {
      const img = container.querySelector('img');
      if (img?.src) return img.src;
    }
    return undefined;
  }

  private extractCategory(): string | undefined {
    return undefined; // Not available as per requirements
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
