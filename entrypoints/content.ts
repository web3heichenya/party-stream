/**
 * Party Stream - Content Script
 * Injected into stream pages, handles WebRTC stream transmission and PiP display
 */

import { createRegionSelector, destroyRegionSelector } from '@/components/region-selector';
import i18n from '@/entrypoints/popup/i18n';
import { createPipOverlay, updatePipOverlay, destroyPipOverlay } from '@/components/pip-overlay';
import { isSupportedPlatform, getStreamerInfo } from '@/services/info-capture/factory';
import { findMainVideoElement, captureVideoStream } from '@/services/dom-capture';
import { StreamSender, StreamReceiver } from '@/services/webrtc-streamer';
import { SUPPORTED_PLATFORM_PATTERNS } from '@/lib/platforms';
import type { CaptureRegion, PipWindow } from '@/types';

import '@/assets/styles/content.css';

export default defineContentScript({
  matches: [...SUPPORTED_PLATFORM_PATTERNS],
  allFrames: false, // Support iframe

  main() {
    console.log('[Party Stream] Content script loaded');
    const pipContainers = new Map<string, HTMLElement>();
    const pipRegions = new Map<string, CaptureRegion>(); // Store latest crop region for each PiP
    const activeSenders = new Map<string, StreamSender>();
    const activeReceivers = new Map<string, StreamReceiver>();

    // Track muted state for each sender's track (captureId -> isMuted)
    const senderTrackMuted = new Map<string, boolean>();

    // ===== Fullscreen Change Handler (moved outside message listener) =====
    document.addEventListener('fullscreenchange', () => {
      const fullscreenElement = document.fullscreenElement;
      pipContainers.forEach((container) => {
        if (fullscreenElement) {
          // Enter fullscreen: Move PiP inside fullscreen element
          fullscreenElement.appendChild(container);
          // Ensure z-index is high enough
          container.style.zIndex = '2147483647';
        } else {
          // Exit fullscreen: Move back to body
          document.body.appendChild(container);
          // Restore default z-index (remove inline style, use CSS class)
          container.style.zIndex = '';
        }
      });
    });

    // ===== Visibility Change Handler (auto-refresh muted tracks) =====
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible') {
        console.log('[Party Stream] Tab became visible, checking tracks...');

        // Check all active senders for muted tracks
        for (const [captureId, isMuted] of senderTrackMuted.entries()) {
          if (isMuted) {
            console.log('[Party Stream] Auto-refreshing muted track for:', captureId);
            await handleRefreshStream(captureId);
          }
        }
      }
    });

    browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      const { type, payload } = message;

      switch (type) {
        case 'SHOW_REGION_SELECTOR':
          showRegionSelector();
          break;

        case 'REGION_SELECTED':
          break;

        case 'REQUEST_STREAM':
          handleRequestStream(payload);
          break;

        case 'SIGNAL_ANSWER': {
          const sender = activeSenders.get(payload.streamId);
          if (sender) sender.handleAnswer(payload.sdp);
          break;
        }

        case 'SIGNAL_CANDIDATE': {
          const s = activeSenders.get(payload.streamId);
          if (s) s.handleCandidate(payload.candidate);

          const r = activeReceivers.get(payload.streamId);
          if (r) r.handleCandidate(payload.candidate);
          break;
        }

        case 'PREPARE_PIP_RECEIVER':
          handlePrepareReceiver(payload);
          break;

        case 'SIGNAL_OFFER': {
          const receiver = activeReceivers.get(payload.streamId);
          if (receiver) receiver.handleOffer(payload.sdp);
          break;
        }

        case 'STOP_STREAM': {
          // Clean up stream sender when PiP is closed
          const sender = activeSenders.get(payload.captureId);
          if (sender) {
            sender.stop();
            activeSenders.delete(payload.captureId);
          }
          break;
        }

        case 'REFRESH_STREAM': {
          // Re-capture video and replace track
          handleRefreshStream(payload.captureId);
          break;
        }

        case 'CLOSE_PIP':
          handleClosePip(payload.pipId);
          break;

        case 'TOGGLE_MUTE': {
          const container = pipContainers.get(payload.pipId);
          if (container) {
            const video = container.querySelector('video') as HTMLVideoElement;
            if (video) {
              // Toggle: if volume is 0, set to 1; otherwise set to 0
              const newVolume = video.volume === 0 || video.muted ? 100 : 0;
              video.volume = newVolume;
              video.muted = newVolume === 0;
              updatePipOverlay(container, { volume: newVolume });
            }
          }
          break;
        }

        case 'UPDATE_PIP': {
          // Handle state updates from background (e.g., volume)
          const { pipId, updates } = payload;
          const container = pipContainers.get(pipId);
          if (!container) break;

          const video = container.querySelector('video') as HTMLVideoElement;

          // Handle volume state
          if (updates.volume !== undefined && video) {
            video.volume = updates.volume;
            video.muted = updates.volume === 0;
            updatePipOverlay(container, { volume: updates.volume });
          }

          // Handle position updates
          if (updates.position) {
            updatePipOverlay(container, { position: updates.position });
          }

          // Handle size updates
          if (updates.size) {
            updatePipOverlay(container, { size: updates.size });
          }

          // Handle other possible updates (e.g., region)
          if (updates.region && video && video.videoWidth > 0) {
            pipRegions.set(pipId, updates.region);
            applyVideoCropping(video, container, updates.region);
          }
          break;
        }

        case 'PIP_UPDATED': {
          const { pipId, updates } = payload;
          // Store latest region to pipRegions
          if (updates.region) {
            pipRegions.set(pipId, updates.region);
            console.log('[Party Stream] Region updated for', pipId, updates.region);
          }
          const container = pipContainers.get(pipId);
          if (container && updates.region) {
            const video = container.querySelector('video');
            if (video && video.videoWidth > 0) {
              applyVideoCropping(video, container, updates.region);
            }
          }
          break;
        }

        case 'CHECK_PLATFORM':
          sendResponse({
            isSupported: isSupportedPlatform(),
            streamerInfo: getStreamerInfo(),
          });
          return true;

        case 'GET_VIEWPORT_SIZE':
          sendResponse({
            width: window.innerWidth,
            height: window.innerHeight,
          });
          return true;
      }
    });

    // ===== Helper: Apply Video Cropping =====
    // region is now normalized coordinates (0-1 range)
    function applyVideoCropping(
      video: HTMLVideoElement,
      container: HTMLElement,
      region: CaptureRegion
    ) {
      if (!region || region.width <= 0 || region.height <= 0 || video.videoWidth === 0) return;

      const widthPct = (1 / region.width) * 100;
      const heightPct = (1 / region.height) * 100;

      const transXPct = region.x * 100;
      const transYPct = region.y * 100;

      // Apply styles
      video.style.setProperty('position', 'absolute', 'important');
      video.style.setProperty('top', '0', 'important');
      video.style.setProperty('left', '0', 'important');
      video.style.setProperty('transform-origin', '0 0', 'important');
      video.style.setProperty('width', `${widthPct}%`, 'important');
      video.style.setProperty('height', `${heightPct}%`, 'important');
      video.style.setProperty('object-fit', 'fill', 'important');
      video.style.setProperty(
        'transform',
        `translate(-${transXPct}%, -${transYPct}%)`,
        'important'
      );
      video.style.setProperty('max-width', 'none', 'important');
      video.style.setProperty('max-height', 'none', 'important');

      console.log('[Party Stream] Cropping applied (CSS):', {
        streamSize: `${video.videoWidth}x${video.videoHeight}`,
        normalizedRegion: region,
        css: {
          width: `${widthPct.toFixed(2)}%`,
          height: `${heightPct.toFixed(2)}%`,
          transform: video.style.transform,
        },
      });
    }

    // ===== Helper: Compute Video Content Rect (Handle object-fit: contain black bars) =====
    function computeContentRect(video: HTMLVideoElement): DOMRect {
      const rect = video.getBoundingClientRect();
      const style = window.getComputedStyle(video);
      const objectFit = style.objectFit || 'contain';

      const videoRatio = video.videoWidth / video.videoHeight;
      const elementRatio = rect.width / rect.height;

      let width = rect.width;
      let height = rect.height;
      let x = rect.left;
      let y = rect.top;

      if (objectFit === 'contain') {
        if (videoRatio > elementRatio) {
          height = width / videoRatio;
          y += (rect.height - height) / 2;
        } else {
          width = height * videoRatio;
          x += (rect.width - width) / 2;
        }
      } else if (objectFit === 'cover') {
        if (videoRatio > elementRatio) {
          // Video Wider, match Height. Width clipped.
          height = rect.height;
          width = height * videoRatio;
          x -= (width - rect.width) / 2;
        } else {
          // Video Taller, match Width. Height clipped.
          width = rect.width;
          height = width / videoRatio;
          y -= (height - rect.height) / 2;
        }
      } else if (objectFit === 'none') {
        width = video.videoWidth;
        height = video.videoHeight;
        x += (rect.width - width) / 2;
        y += (rect.height - height) / 2;
      } else if (objectFit === 'scale-down') {
        const containW = videoRatio > elementRatio ? rect.width : rect.height * videoRatio;
        const containH = videoRatio > elementRatio ? rect.width / videoRatio : rect.height;
        if (containW < video.videoWidth || containH < video.videoHeight) {
          width = containW;
          height = containH;
          x = rect.left + (rect.width - width) / 2;
          y = rect.top + (rect.height - height) / 2;
        } else {
          width = video.videoWidth;
          height = video.videoHeight;
          x += (rect.width - width) / 2;
          y += (rect.height - height) / 2;
        }
      }
      // fill: Default x,y,w,h (whole rect)

      return new DOMRect(x, y, width, height);
    }

    // ===== Sender (Source) =====

    async function handleRequestStream(payload: {
      targetTabId: number;
      captureId: string;
      region: CaptureRegion;
      pipId: string;
    }) {
      console.log('[Party Stream] Received stream request', payload);

      // Wait for video element with retry
      let videoEl: HTMLVideoElement | HTMLCanvasElement | null = null;
      const maxRetries = 10;
      const retryDelay = 500;

      for (let i = 0; i < maxRetries; i++) {
        videoEl = findMainVideoElement();
        if (videoEl) break;
        console.log(`[Party Stream] Video element not found, retrying (${i + 1}/${maxRetries})...`);
        await new Promise((r) => setTimeout(r, retryDelay));
      }

      if (!videoEl) {
        console.error('[Party Stream] Video element not found after retries');
        return;
      }

      console.log('[Party Stream] Found video element:', videoEl);

      // Ensure video is playing before capture (prevents track muted in background tab)
      if (videoEl instanceof HTMLVideoElement && videoEl.paused) {
        await videoEl.play().catch(() => {});
      }

      // --- Compute Corrected Region (Relative to video resolution) ---
      if (videoEl instanceof HTMLVideoElement) {
        const videoWidth = videoEl.videoWidth;
        const videoHeight = videoEl.videoHeight;

        if (videoWidth && videoHeight) {
          let normalizedRegion: CaptureRegion;

          console.log('[Party Stream] Incoming region:', payload.region);

          // Check if region is already normalized (all values between 0-1)
          // This happens when restoring from scene or unpinned window
          // A region is considered normalized if width and height are <= 1
          // (pixel coords would have width/height in hundreds or thousands)
          const isAlreadyNormalized =
            payload.region.width > 0 &&
            payload.region.width <= 1 &&
            payload.region.height > 0 &&
            payload.region.height <= 1;

          console.log('[Party Stream] isAlreadyNormalized:', isAlreadyNormalized);

          if (isAlreadyNormalized) {
            // Region is already normalized (from restored capture), use as-is
            normalizedRegion = { ...payload.region };
          } else {
            // Use computeContentRect to get real video display area (exclude black bars)
            const contentRect = computeContentRect(videoEl);

            // Compute offset relative to display area (pixels)
            const relX = payload.region.x - contentRect.left;
            const relY = payload.region.y - contentRect.top;

            normalizedRegion = {
              x: relX / contentRect.width,
              y: relY / contentRect.height,
              width: payload.region.width / contentRect.width,
              height: payload.region.height / contentRect.height,
            };

            // Boundary protection
            normalizedRegion.x = Math.max(0, Math.min(1, normalizedRegion.x));
            normalizedRegion.y = Math.max(0, Math.min(1, normalizedRegion.y));
            normalizedRegion.width = Math.min(1 - normalizedRegion.x, normalizedRegion.width);
            normalizedRegion.height = Math.min(1 - normalizedRegion.y, normalizedRegion.height);
          }

          // Send normalized coordinates to Receiver
          browser.runtime.sendMessage({
            type: 'UPDATE_PIP_STATE',
            payload: {
              pipId: payload.pipId,
              updates: { region: normalizedRegion },
            },
          });
        }
      }
      // ---------------------------------------------

      const stream = captureVideoStream(videoEl);
      if (!stream) {
        console.error('[Party Stream] Failed to capture video stream');
        return;
      }

      // Monitor track state for auto-refresh
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        senderTrackMuted.set(payload.captureId, videoTrack.muted);

        videoTrack.onmute = () => {
          console.log('[Party Stream] Track muted (no data):', payload.captureId);
          senderTrackMuted.set(payload.captureId, true);
        };

        videoTrack.onunmute = () => {
          console.log('[Party Stream] Track unmuted (data flowing):', payload.captureId);
          senderTrackMuted.set(payload.captureId, false);
        };
      }

      const sender = new StreamSender(payload.captureId, payload.targetTabId);
      await sender.start(stream);

      activeSenders.set(payload.captureId, sender);
    }

    // ===== Refresh Stream (Source Side) =====

    async function handleRefreshStream(captureId: string) {
      console.log('[Party Stream] Refreshing stream:', captureId);

      const sender = activeSenders.get(captureId);
      if (!sender) {
        console.warn('[Party Stream] No active sender for captureId:', captureId);
        return;
      }

      // Re-find the video element
      const videoEl = findMainVideoElement();
      if (!videoEl) {
        console.error('[Party Stream] Video element not found during refresh');
        return;
      }

      // Ensure video is playing
      if (videoEl instanceof HTMLVideoElement && videoEl.paused) {
        await videoEl.play().catch(() => {});
      }

      // Re-capture the stream
      const newStream = captureVideoStream(videoEl);
      if (!newStream) {
        console.error('[Party Stream] Failed to capture video stream during refresh');
        return;
      }

      // Replace the track
      const success = await sender.replaceTrack(newStream);
      if (success) {
        console.log('[Party Stream] Stream refreshed successfully');
      } else {
        console.error('[Party Stream] Failed to replace track');
      }
    }

    // ===== Receiver =====

    function handlePrepareReceiver(payload: { window: PipWindow; captureId: string }) {
      console.log('[Party Stream] Preparing to receive stream', payload);

      const pipWindow = payload.window;
      const streamId = payload.captureId;

      const container = createPipOverlay({
        window: pipWindow,
        onClose: (id) => {
          browser.runtime.sendMessage({ type: 'CLOSE_PIP', payload: { pipId: id } });
          handleClosePip(id);
        },
        onVolumeChange: (id, volume) => {
          browser.runtime.sendMessage({ type: 'UPDATE_VOLUME', payload: { pipId: id, volume } });
          const cont = pipContainers.get(id);
          if (cont) {
            const vid = cont.querySelector('video');
            if (vid) vid.volume = volume;
          }
        },
        onRefresh: (id) => {
          browser.runtime.sendMessage({ type: 'REFRESH_STREAM', payload: { pipId: id } });
        },
        onPositionChange: (id, position) => {
          browser.runtime.sendMessage({
            type: 'UPDATE_WINDOW_POSITION',
            payload: { pipId: id, position },
          });
        },
        onSizeChange: (id, size) => {
          browser.runtime.sendMessage({
            type: 'UPDATE_WINDOW_SIZE',
            payload: { pipId: id, size },
          });
          // Recompute crop on size change - using latest region
          const video = container.querySelector('video');
          const latestRegion = pipRegions.get(pipWindow.id);
          if (video && latestRegion) {
            applyVideoCropping(video, container, latestRegion);
          }
        },
      });

      pipContainers.set(pipWindow.id, container);
      document.body.appendChild(container);

      const receiver = new StreamReceiver(streamId, pipWindow.sourceTabId);

      receiver.onTrack = (stream) => {
        const video = container.querySelector('video');
        const placeholder = container.querySelector('.ps-pip-placeholder') as HTMLElement;

        if (video) {
          video.srcObject = stream;
          video.muted = true;
          video.autoplay = true;
          video.playsInline = true;

          video.style.setProperty('display', 'block', 'important');
          if (placeholder) placeholder.style.setProperty('display', 'none', 'important');

          // Clear potential old styles (use important)
          video.style.setProperty('width', '', 'important');
          video.style.setProperty('height', '', 'important');
          video.style.setProperty('object-fit', '', 'important');

          video.addEventListener('loadedmetadata', () => {
            console.log('[Party Stream] Video metadata loaded, videoWidth:', video.videoWidth);
            // Use latest region (if PIP_UPDATED received)
            const latestRegion = pipRegions.get(pipWindow.id);
            if (latestRegion) {
              console.log('[Party Stream] Using corrected region:', latestRegion);
              applyVideoCropping(video, container, latestRegion);
            } else {
              // Corrected region not received yet, wait for PIP_UPDATED
              console.log('[Party Stream] Waiting for corrected region...');
            }
          });

          video
            .play()
            .then(() => console.log('[Party Stream] Auto-play successful'))
            .catch((e) => console.warn('[Party Stream] Auto-play failed:', e));
        }
      };

      activeReceivers.set(streamId, receiver);
    }

    // ===== Common Logic =====

    function handleClosePip(pipId: string) {
      const container = pipContainers.get(pipId);
      if (container) {
        destroyPipOverlay(container);
        pipContainers.delete(pipId);
      }
    }

    async function showRegionSelector() {
      destroyRegionSelector();

      // Get localized hint text
      const hintText = i18n.global.t('home.dragToSelect');

      const result = await createRegionSelector({
        i18n: { hintText },
      });
      if (result) {
        browser.runtime.sendMessage({
          type: 'REGION_SELECTED',
          payload: result,
        });
        showSuccess(i18n.global.t('home.regionSelectedSuccess'));
      }
    }

    function showToast(message: string, _type: 'info' | 'success' | 'error') {
      const toast = document.createElement('div');
      toast.textContent = message;
      toast.style.cssText = `position: fixed; top: 20px; left: 50%; transform: translateX(-50%); padding: 10px 20px; background: rgba(0,0,0,0.75); color: white; border-radius: 20px; z-index: 2147483647; font-size: 14px; box-shadow: 0 4px 12px rgba(0,0,0,0.2); backdrop-filter: none; pointer-events: none;`;
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 3000);
    }
    function showSuccess(msg: string) {
      showToast(msg, 'success');
    }
  },
});
