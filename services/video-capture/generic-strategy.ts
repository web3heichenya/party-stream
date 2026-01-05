import type { VideoCaptureStrategy } from '@/types';
import { querySelectorAllDeep } from '@/utils/dom-utils';

export class GenericStrategy implements VideoCaptureStrategy {
  platformId = 'unknown' as const;

  findVideoElement(): HTMLVideoElement | HTMLCanvasElement | null {
    console.log('[GenericStrategy] Starting to search for video source...');

    // Only search for Video, but use deep search for generality as modern pages often use shadow dom
    const videos = querySelectorAllDeep('video') as HTMLVideoElement[];

    const validVideos = videos.filter((v) => {
      const rect = v.getBoundingClientRect();
      const hasSize = rect.width > 200 && rect.height > 150; // Generic strategy is stricter on size
      const isVisible = v.style.display !== 'none' && v.style.visibility !== 'hidden';
      const hasData = v.readyState >= 1;
      return hasSize && isVisible && hasData;
    });

    if (validVideos.length === 0) return null;

    // Sort by area
    validVideos.sort((a, b) => {
      const rectA = a.getBoundingClientRect();
      const rectB = b.getBoundingClientRect();
      return rectB.width * rectB.height - rectA.width * rectA.height;
    });

    console.log('[GenericStrategy] Selected Video:', validVideos[0]);
    return validVideos[0];
  }
}
