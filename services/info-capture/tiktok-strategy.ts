import type { InfoCaptureStrategy } from './types';
import type { StreamerInfo } from '@/types';
import { PLATFORM_LABELS } from '@/lib/platforms';

export class TiktokInfoStrategy implements InfoCaptureStrategy {
  platformId = 'tiktok' as const;
  platformLabel = PLATFORM_LABELS.tiktok;
  hostPatterns = [/tiktok\.com/];

  private roomIdExtractor(url: string): string {
    // https://www.tiktok.com/@username/live or just @username (if live acts as modal)
    // We usually want the username as the identifier if a numeric room ID isn't obvious in URL
    const match = url.match(/tiktok\.com\/@([^/]+)/);
    return match?.[1] || '';
  }

  private extractName(): string {
    // Try title first as it's often cleaner: "User (@handle) LIVE | TikTok"
    // But user wants DOM selectors.
    // Provided: <a href="/@lgang.x" ...><div...><p class="truncate P3-Semibold ...">L-GANG 👹</p>...

    // Strategy 1: Look for the specific structure for streamer name in live view
    // Often best to look for the anchor that links to profile
    const profileLinks = Array.from(document.querySelectorAll('a[href^="/@"]'));

    // In a live room, the profile link is usually near the top/head info
    // We can filter for one that contains a P3-Semibold paragraph or looks like the main one
    for (const link of profileLinks) {
      // Check if it has the specific class structure mentioned
      // <p class="truncate P3-Semibold text-UIText1 ...">
      const nameP = link.querySelector('p'); // often the name is in a p tag
      if (nameP?.textContent) {
        // A heuristic to check if this is the main streamer name (often larger text or specific font weight)
        // But simplistic approach:
        return nameP.textContent.trim();
      }
    }

    // Fallback: Document title parsing
    // <title>L-GANG 👹 (@lgang.x) 正在直播 - TikTok 直播</title>
    const title = document.title;
    const titleMatch = title.match(/^(.*?) \(@/); // "Name (@handle"
    if (titleMatch) return titleMatch[1];

    return 'Unknown Streamer';
  }

  private extractAvatar(): string | undefined {
    // User provided: <img ... class="tux-avatar__indicator-Cwjsrs" ...>
    // Relying on partial class match "tux-avatar" might be safer
    const images = Array.from(document.querySelectorAll('img'));
    const avatar = images.find((img) => img.className.includes('tux-avatar') && img.src);
    if (avatar) return avatar.src;

    // Fallback: Look for profile link and image inside
    const profileLink = document.querySelector('a[href^="/@"]');
    if (profileLink) {
      const img = profileLink.querySelector('img');
      if (img?.src) return img.src;
    }

    return undefined;
  }

  private extractCategory(): string | undefined {
    return undefined; // Not available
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
