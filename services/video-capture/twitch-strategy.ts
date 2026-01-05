import type { VideoCaptureStrategy } from '@/types';
import { querySelectorAllDeep } from '@/utils/dom-utils';

export class TwitchStrategy implements VideoCaptureStrategy {
  platformId = 'twitch' as const;

  findVideoElement(): HTMLVideoElement | HTMLCanvasElement | null {
    console.log('[TwitchStrategy] Starting to search for video source...');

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

        // Prioritize blob sources (Twitch uses blobs)
        if (a.src.startsWith('blob:') || a.currentSrc.startsWith('blob:')) scoreA += 50;
        if (b.src.startsWith('blob:') || b.currentSrc.startsWith('blob:')) scoreB += 50;

        // Prioritize larger size
        const rectA = a.getBoundingClientRect();
        const rectB = b.getBoundingClientRect();
        scoreA += rectA.width * rectA.height * 0.001;
        scoreB += rectB.width * rectB.height * 0.001;

        return scoreB - scoreA;
      });
      console.log('[TwitchStrategy] Selected Video:', sorted[0]);
      return sorted[0];
    }

    return null;
  }
}
