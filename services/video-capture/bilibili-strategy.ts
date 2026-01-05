import type { VideoCaptureStrategy } from '@/types';
import { querySelectorAllDeep } from '@/utils/dom-utils';

export class BilibiliStrategy implements VideoCaptureStrategy {
  platformId = 'bilibili' as const;

  findVideoElement(): HTMLVideoElement | HTMLCanvasElement | null {
    console.log('[BilibiliStrategy] Starting to search for video source...');

    // Bilibili is usually in the main document or Shadow DOM
    const videos = querySelectorAllDeep('video') as HTMLVideoElement[];

    // Filtering logic
    const validVideos = videos.filter((v) => {
      const rect = v.getBoundingClientRect();
      // Bilibili player is usually larger
      const visible = rect.width > 200 && rect.height > 100;
      // Must have data
      const hasData = v.readyState >= 1;

      return visible && hasData;
    });

    if (validVideos.length > 0) {
      // Sort
      validVideos.sort((a, b) => {
        // Prioritize playing
        if (a.paused !== b.paused) return a.paused ? 1 : -1;

        // Then by area
        const rectA = a.getBoundingClientRect();
        const rectB = b.getBoundingClientRect();
        return rectB.width * rectB.height - rectA.width * rectA.height;
      });

      console.log('[BilibiliStrategy] Selected Video:', validVideos[0]);
      return validVideos[0];
    }

    return null;
  }
}
