/**
 * DOM Video Capture
 * Capture video stream directly from DOM elements
 */
import { VideoCaptureStrategyFactory } from '@/services/video-capture/factory';

/**
 * Find the main video source on the page (Video or Canvas)
 * Use strategy pattern to automatically select the best search algorithm based on the current platform
 */
export function findMainVideoElement(): HTMLVideoElement | HTMLCanvasElement | null {
  const strategy = VideoCaptureStrategyFactory.getStrategy(window.location.href);
  console.log(`[DOM Capture] Using strategy: ${strategy.platformId}`);
  return strategy.findVideoElement();
}

/**
 * Capture stream from element
 */
export function captureVideoStream(
  element: HTMLVideoElement | HTMLCanvasElement
): MediaStream | null {
  try {
    let stream: MediaStream | null = null;

    if (element instanceof HTMLVideoElement) {
      interface CaptureVideoElement extends HTMLVideoElement {
        captureStream?: () => MediaStream;
        mozCaptureStream?: () => MediaStream;
      }

      // If video is crossOrigin, captureStream might throw SecurityError
      // But Huya's blob: should be same-origin (created by page JS)

      if (typeof (element as CaptureVideoElement).captureStream === 'function') {
        // @ts-expect-error - captureStream is not in TS libdom typings for HTMLVideoElement
        stream = (element as CaptureVideoElement).captureStream();
      } else if (typeof (element as CaptureVideoElement).mozCaptureStream === 'function') {
        // @ts-expect-error - mozCaptureStream is Firefox-specific and not in TS libdom typings
        stream = (element as CaptureVideoElement).mozCaptureStream();
      }
    } else if (element instanceof HTMLCanvasElement) {
      stream = element.captureStream(30); // 30 FPS
    }

    if (stream) {
      // Check if stream is active
      const track = stream.getVideoTracks()[0];
      if (track) {
        console.log(
          `[DOM Capture] Stream capture successful: enabled=${track.enabled}, readyState=${track.readyState}, label=${track.label}`
        );

        // Monitor track state
        track.onended = () => console.warn('[DOM Capture] Track ended unexpectedly');
        track.onmute = () => console.warn('[DOM Capture] Track muted (no data)');
        track.onunmute = () => console.log('[DOM Capture] Track unmuted (data flowing)');
      } else {
        console.warn('[DOM Capture] Stream captured but empty (no track)');
      }
    }
    return stream;
  } catch (error) {
    console.error('[DOM Capture] Capture failed:', error);
    return null;
  }
}

export function getVideoRelativeCoordinates(video: HTMLElement, region: { x: number; y: number }) {
  const rect = video.getBoundingClientRect();
  return {
    x: region.x - rect.left,
    y: region.y - rect.top,
  };
}
