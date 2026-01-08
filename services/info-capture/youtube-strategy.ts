import type { InfoCaptureStrategy } from './types';
import type { StreamerInfo } from '@/types';
import { PLATFORM_LABELS } from '@/lib/platforms';
import { querySelectorAllDeep } from '@/lib/utils';

export class YouTubeInfoStrategy implements InfoCaptureStrategy {
  platformId = 'youtube' as const;
  platformLabel = PLATFORM_LABELS.youtube;
  hostPatterns = [/youtube\.com/];

  private roomIdExtractor(url: string): string {
    // https://www.youtube.com/live/VIDEO_ID
    // https://www.youtube.com/watch?v=VIDEO_ID
    const liveMatch = url.match(/youtube\.com\/live\/([^/?#]+)/);
    if (liveMatch) return liveMatch[1];

    const watchMatch = url.match(/youtube\.com\/watch\?.*v=([^&#]+)/);
    if (watchMatch) return watchMatch[1];

    return '';
  }

  private extractName(): string {
    // ytd-channel-name yt-formatted-string#text a
    const element = document.querySelector('ytd-channel-name yt-formatted-string#text a');
    if (element?.textContent?.trim()) {
      return element.textContent.trim();
    }

    // Fallback: try video owner renderer
    const fallback = document.querySelector('ytd-video-owner-renderer yt-formatted-string#text');
    if (fallback?.textContent?.trim()) {
      return fallback.textContent.trim();
    }

    return 'Unknown Streamer';
  }

  private extractAvatar(): string | undefined {
    // Try deep selection for avatar
    // ytd-video-owner-renderer -> #avatar -> img
    const avatars = querySelectorAllDeep('#avatar img');
    const validAvatar = avatars.find((img) => {
      const src = (img as HTMLImageElement).src;
      return src && src.indexOf('ggpht.com') > -1;
    });

    if (validAvatar) {
      return (validAvatar as HTMLImageElement).src;
    }

    // Fallback: simple selector
    const img = document.querySelector('yt-img-shadow#avatar img#img');
    return (img as HTMLImageElement)?.src || undefined;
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
      // YouTube Live does not display category (same as Douyin)
    };
  }
}
