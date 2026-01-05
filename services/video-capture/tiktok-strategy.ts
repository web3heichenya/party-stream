import type { VideoCaptureStrategy } from '@/types';
import { querySelectorAllDeep } from '@/utils/dom-utils';

export class TiktokStrategy implements VideoCaptureStrategy {
  platformId = 'tiktok' as const;

  findVideoElement(): HTMLVideoElement | HTMLCanvasElement | null {
    console.log('[TiktokStrategy] Starting to search for video source...');

    // TikTok often uses xgplayer
    const videos = querySelectorAllDeep('video') as HTMLVideoElement[];

    const validVideos = videos.filter((v) => {
      const rect = v.getBoundingClientRect();
      const visible =
        rect.width > 50 &&
        rect.height > 50 &&
        v.style.display !== 'none' &&
        v.style.visibility !== 'hidden';
      const hasData = v.readyState > 0;
      return visible && hasData;
    });

    if (validVideos.length > 0) {
      const sorted = validVideos.sort((a, b) => {
        let scoreA = 0;
        let scoreB = 0;

        // Prioritize xgplayer
        if (a.closest('.xgplayer')) scoreA += 100;
        if (b.closest('.xgplayer')) scoreB += 100;

        // Prioritize larger size
        const rectA = a.getBoundingClientRect();
        const rectB = b.getBoundingClientRect();
        scoreA += rectA.width * rectA.height * 0.001;
        scoreB += rectB.width * rectB.height * 0.001;

        return scoreB - scoreA;
      });
      console.log('[TiktokStrategy] Selected Video:', sorted[0]);
      return sorted[0];
    }

    return null;
  }
}
