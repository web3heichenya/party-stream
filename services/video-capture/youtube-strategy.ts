import type { VideoCaptureStrategy } from '@/types';
import { querySelectorAllDeep } from '@/lib/utils';

export class YouTubeStrategy implements VideoCaptureStrategy {
  platformId = 'youtube' as const;

  findVideoElement(): HTMLVideoElement | HTMLCanvasElement | null {
    console.log('[YouTubeStrategy] Starting to search for video source...');

    // Primary: Look for YouTube's main video element
    const mainVideo = document.querySelector('video.html5-main-video') as HTMLVideoElement;
    if (mainVideo && this.isValidVideo(mainVideo)) {
      console.log('[YouTubeStrategy] Found main video:', mainVideo);
      return mainVideo;
    }

    // Fallback: Search all videos using deep query
    const videos = querySelectorAllDeep('video') as HTMLVideoElement[];

    const validVideos = videos.filter((v) => this.isValidVideo(v));

    if (validVideos.length > 0) {
      const sorted = validVideos.sort((a, b) => {
        let scoreA = 0;
        let scoreB = 0;

        // Prioritize blob sources (YouTube uses blobs)
        if (a.src.startsWith('blob:') || a.currentSrc.startsWith('blob:')) scoreA += 50;
        if (b.src.startsWith('blob:') || b.currentSrc.startsWith('blob:')) scoreB += 50;

        // Prioritize larger size
        const rectA = a.getBoundingClientRect();
        const rectB = b.getBoundingClientRect();
        scoreA += rectA.width * rectA.height * 0.001;
        scoreB += rectB.width * rectB.height * 0.001;

        return scoreB - scoreA;
      });
      console.log('[YouTubeStrategy] Selected Video:', sorted[0]);
      return sorted[0];
    }

    return null;
  }

  private isValidVideo(v: HTMLVideoElement): boolean {
    const rect = v.getBoundingClientRect();
    const visible =
      rect.width > 50 &&
      rect.height > 50 &&
      v.style.display !== 'none' &&
      v.style.visibility !== 'hidden';
    const hasData = v.readyState > 0;
    return visible && hasData;
  }
}
