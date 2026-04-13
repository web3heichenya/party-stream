import type { VideoCaptureStrategy } from '@/types';
import { querySelectorAllDeep } from '@/lib/utils';

export class DouyuStrategy implements VideoCaptureStrategy {
  platformId = 'douyu' as const;

  findVideoElement(): HTMLVideoElement | HTMLCanvasElement | null {
    // keep quiet by default

    const videos = querySelectorAllDeep('video') as HTMLVideoElement[];

    const validVideos = videos.filter((v) => {
      const rect = v.getBoundingClientRect();
      const visible = rect.width > 100 && rect.height > 50;
      const hasData = v.readyState >= 1;
      return visible && hasData;
    });

    if (validVideos.length > 0) {
      validVideos.sort((a, b) => {
        if (a.paused !== b.paused) return a.paused ? 1 : -1;
        const rectA = a.getBoundingClientRect();
        const rectB = b.getBoundingClientRect();
        return rectB.width * rectB.height - rectA.width * rectA.height;
      });
      // ok
      return validVideos[0];
    }

    return null;
  }
}
