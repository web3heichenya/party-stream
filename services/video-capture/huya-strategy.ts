import type { VideoCaptureStrategy } from '@/types';
import { querySelectorAllDeep } from '@/utils/dom-utils';

export class HuyaStrategy implements VideoCaptureStrategy {
  platformId = 'huya' as const;

  findVideoElement(): HTMLVideoElement | HTMLCanvasElement | null {
    console.log('[HuyaStrategy] Starting to search for video source...');

    // 1. Search Video
    const videos = querySelectorAllDeep('video') as HTMLVideoElement[];

    const validVideos = videos.filter((v) => {
      const rect = v.getBoundingClientRect();
      const visible =
        rect.width > 1 || (v.style.display !== 'none' && v.style.visibility !== 'hidden');
      const hasSrc = v.currentSrc || v.src;
      const hasData = v.readyState > 0;
      return visible && (hasSrc || hasData);
    });

    if (validVideos.length > 0) {
      const sorted = validVideos.sort((a, b) => {
        let scoreA = 0; // Local variable to prevent closure pollution
        let scoreB = 0;

        // 1. Huya specialization: id="hy-video" has extremely high weight
        if (a.id === 'hy-video') scoreA += 10000;
        if (b.id === 'hy-video') scoreB += 10000;

        // 2. Playback status
        if (!a.paused) scoreA += 100;
        if (!b.paused) scoreB += 100;

        // 3. Data source: Blob priority
        if (a.currentSrc?.startsWith('blob:')) scoreA += 50;
        if (b.currentSrc?.startsWith('blob:')) scoreB += 50;

        // 4. Size
        const rectA = a.getBoundingClientRect();
        const rectB = b.getBoundingClientRect();
        scoreA += rectA.width * rectA.height * 0.0001;
        scoreB += rectB.width * rectB.height * 0.0001;

        return scoreB - scoreA;
      });

      const bestVideo = sorted[0];
      console.log('[HuyaStrategy] Selected Video:', bestVideo.id, bestVideo.className);
      return bestVideo;
    }

    // 2. Search Canvas (fallback)
    const canvases = querySelectorAllDeep('canvas') as HTMLCanvasElement[];
    if (canvases.length > 0) {
      const validCanvases = canvases.filter((c) => {
        const rect = c.getBoundingClientRect();
        return rect.width > 200 && rect.height > 150;
      });

      if (validCanvases.length > 0) {
        validCanvases.sort((a, b) => {
          const rectA = a.getBoundingClientRect();
          const rectB = b.getBoundingClientRect();
          return rectB.width * rectB.height - rectA.width * rectA.height;
        });
        console.log('[HuyaStrategy] Selected Canvas:', validCanvases[0]);
        return validCanvases[0];
      }
    }

    return null;
  }
}
