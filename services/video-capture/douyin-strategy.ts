import type { VideoCaptureStrategy } from '@/types';
import { querySelectorAllDeep } from '@/utils/dom-utils';

export class DouyinStrategy implements VideoCaptureStrategy {
  platformId = 'douyin' as const;

  findVideoElement(): HTMLVideoElement | HTMLCanvasElement | null {
    console.log('[DouyinStrategy] Starting to search for video source...');

    // Douyin usually uses standard video tags
    const videos = querySelectorAllDeep('video') as HTMLVideoElement[];

    const validVideos = videos.filter((v) => {
      const rect = v.getBoundingClientRect();
      const visible =
        rect.width > 50 &&
        rect.height > 50 &&
        v.style.display !== 'none' &&
        v.style.visibility !== 'hidden';
      const hasSrc = v.currentSrc || v.src;
      const hasData = v.readyState > 0;
      return visible && (hasSrc || hasData);
    });

    if (validVideos.length > 0) {
      // Sort by size
      const sorted = validVideos.sort((a, b) => {
        const rectA = a.getBoundingClientRect();
        const rectB = b.getBoundingClientRect();
        return rectB.width * rectB.height - rectA.width * rectA.height;
      });
      console.log('[DouyinStrategy] Selected Video:', sorted[0]);
      return sorted[0];
    }

    return null;
  }
}
