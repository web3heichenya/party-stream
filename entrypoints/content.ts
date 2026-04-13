/**
 * Party Stream - Content Script
 * Injected into stream pages, handles WebRTC stream transmission and PiP display
 */

import { createRegionSelector, destroyRegionSelector } from '@/components/region-selector';
import { ensureOverlayRoot, moveOverlayHost } from '@/components/overlay-root';
import i18n from '@/entrypoints/popup/i18n';
import { createPipOverlay, updatePipOverlay, destroyPipOverlay } from '@/components/pip-overlay';
import { DEFAULT_VIDEO_QUICK_ACTIONS_ENABLED, getVideoQuickActionsEnabled } from '@/lib/settings';
import { isSupportedPlatform, getStreamerInfo } from '@/services/info-capture/factory';
import { findMainVideoElement, captureVideoStream } from '@/services/dom-capture';
import { getKeepaliveProfile, PARTY_STREAM_KEEPALIVE_EVENT } from '@/services/keepalive-profile';
import {
  isNativePictureInPictureSupported,
  openNativePictureInPicture,
} from '@/services/native-pip';
import { findQuickActionVideoById, initVideoQuickActions } from '@/services/video-quick-actions';
import { StreamSender, StreamReceiver } from '@/services/webrtc-streamer';
import type { CaptureRegion, GenericMediaInfo, PipWindow } from '@/types';

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: false, // Support iframe

  main() {
    // Keep logs quiet by default; warn/error are still surfaced.
    const overlayRoot = ensureOverlayRoot();
    const pipContainers = new Map<string, HTMLElement>();
    const pipRegions = new Map<string, CaptureRegion>(); // Store latest crop region for each PiP
    const pipVolumes = new Map<string, number>(); // Store latest volume (0-100) for each PiP
    const pipStreamIds = new Map<string, string>(); // pipId -> captureId(streamId), for receiver cleanup
    const activeSenders = new Map<string, StreamSender>();
    const activeReceivers = new Map<string, StreamReceiver>();
    const captureElementIds = new Map<string, string>();

    // Track muted state for each sender's track (captureId -> isMuted)
    const senderTrackMuted = new Map<string, boolean>();
    const keepaliveProfile = getKeepaliveProfile(getStreamerInfo().platform);
    let keepaliveEnabled = false;

    function safeRuntimeSendMessage(message: unknown) {
      try {
        return browser.runtime.sendMessage(message).catch((e) => {
          console.warn('[Party Stream] runtime.sendMessage failed:', e);
          return undefined;
        });
      } catch (e) {
        console.warn('[Party Stream] runtime.sendMessage threw (context invalidated?):', e);
        return Promise.resolve(undefined);
      }
    }

    function playVideoSafely(video: HTMLVideoElement) {
      const expectedStream = video.srcObject;
      video.play().catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          setTimeout(() => {
            if (video.srcObject !== expectedStream) return;
            video.play().catch((retryError) => {
              if (!(retryError instanceof DOMException && retryError.name === 'AbortError')) {
                console.warn('[Party Stream] Auto-play retry failed:', retryError);
              }
            });
          }, 60);
          return;
        }
        console.warn('[Party Stream] Auto-play failed:', error);
      });
    }

    function resolveSourceElement(
      sourceElementId?: string
    ): HTMLVideoElement | HTMLCanvasElement | null {
      if (sourceElementId) {
        const targetVideo = findQuickActionVideoById(sourceElementId);
        if (targetVideo) return targetVideo;
      }
      return findMainVideoElement();
    }

    function buildUnknownPlatformInfo(mediaInfo: GenericMediaInfo) {
      return {
        platform: 'unknown' as const,
        platformLabel: mediaInfo.platformLabel,
        roomId: mediaInfo.roomUrl,
        streamerName: mediaInfo.streamerName,
        roomUrl: mediaInfo.roomUrl,
      };
    }

    function syncKeepalive() {
      if (!keepaliveProfile.enabled) return;

      const shouldEnable = activeSenders.size > 0;
      if (shouldEnable === keepaliveEnabled) return;

      keepaliveEnabled = shouldEnable;
      window.dispatchEvent(
        new CustomEvent(PARTY_STREAM_KEEPALIVE_EVENT, {
          detail: { active: shouldEnable },
        })
      );
    }

    window.addEventListener('pagehide', () => {
      if (!keepaliveEnabled) return;
      keepaliveEnabled = false;
      window.dispatchEvent(
        new CustomEvent(PARTY_STREAM_KEEPALIVE_EVENT, {
          detail: { active: false },
        })
      );
    });

    // ===== Fullscreen Change Handler (moved outside message listener) =====
    document.addEventListener('fullscreenchange', () => {
      moveOverlayHost(document.fullscreenElement as HTMLElement | null);
    });

    // ===== Visibility Change Handler (auto-refresh muted tracks) =====
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible') {
        // Check all active senders for muted tracks
        for (const [captureId, isMuted] of senderTrackMuted.entries()) {
          if (isMuted) {
            await handleRefreshStream(captureId);
          }
        }
      }
    });

    browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
      // Verify message comes from this extension
      if (sender.id !== browser.runtime.id) {
        console.warn('[Party Stream] Ignoring message from unknown sender:', sender.id);
        return;
      }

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
            syncKeepalive();
          }
          senderTrackMuted.delete(payload.captureId);
          captureElementIds.delete(payload.captureId);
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
              // Toggle: if volume is 0, set to 100; otherwise set to 0 (0-100 integer range)
              const newVolume = video.volume === 0 || video.muted ? 100 : 0;
              video.volume = newVolume / 100; // Convert to 0-1 for HTMLVideoElement
              video.muted = newVolume === 0;
              pipVolumes.set(payload.pipId, newVolume);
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

          // Handle volume state (0-100 integer range)
          if (updates.volume !== undefined && video) {
            pipVolumes.set(pipId, updates.volume);
            video.volume = updates.volume / 100; // Convert to 0-1 for HTMLVideoElement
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
            // ok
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

    void (async () => {
      const quickActionsEnabled =
        (await getVideoQuickActionsEnabled().catch(() => DEFAULT_VIDEO_QUICK_ACTIONS_ENABLED)) ??
        DEFAULT_VIDEO_QUICK_ACTIONS_ENABLED;

      if (!quickActionsEnabled) return;

      initVideoQuickActions({
        labels: {
          nativePip: i18n.global.t('actions.nativePip'),
          float: i18n.global.t('actions.float'),
          selectRegion: i18n.global.t('actions.selectRegion'),
          deploy: i18n.global.t('actions.deployHere'),
          hideForPage: i18n.global.t('actions.hideForPage'),
        },
        getState: async () => {
          const quickState = await browser.runtime.sendMessage({ type: 'GET_QUICK_ACTION_STATE' });

          return {
            canNativePip: isNativePictureInPictureSupported(),
            isSupported: isSupportedPlatform(),
            deployableCount: quickState?.deployableCount || 0,
          };
        },
        onNativePip: async (target) => {
          const video = findQuickActionVideoById(target.id);
          const result = await openNativePictureInPicture(video);
          if (result.success) return;

          if (result.reason === 'unsupported') {
            showToast(i18n.global.t('home.nativePipUnsupported'));
            return;
          }

          if (result.reason === 'disabled') {
            showToast(i18n.global.t('home.nativePipDisabled'));
            return;
          }

          if (result.reason === 'not-found') {
            showToast(i18n.global.t('home.nativePipVideoUnavailable'));
            return;
          }

          showToast(i18n.global.t('home.nativePipFailed'));
        },
        onFloat: async (target) => {
          const info = isSupportedPlatform()
            ? getStreamerInfo()
            : buildUnknownPlatformInfo(target.mediaInfo);
          const response = await browser.runtime.sendMessage({
            type: 'CREATE_PENDING_CAPTURE',
            payload: {
              sourceElementId: target.id,
              sourceAspectRatio: target.aspectRatio,
              streamerInfo: info,
              region: { x: 0, y: 0, width: 1, height: 1 },
            },
          });
          if (response?.success) {
            showSuccess(i18n.global.t('home.pendingAddedSuccess'));
          }
        },
        onSelectRegion: async () => {
          await showRegionSelector();
        },
        onDeploy: async () => {
          await browser.runtime.sendMessage({ type: 'DEPLOY_ALL_PENDING_TO_CURRENT_TAB' });
        },
      });
    })();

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

      // Intentionally no logging here (called frequently and can spam consoles).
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
      sourceElementId?: string;
    }) {
      // Wait for video element with retry
      let videoEl: HTMLVideoElement | HTMLCanvasElement | null = null;
      const maxRetries = 10;
      const retryDelay = 500;

      for (let i = 0; i < maxRetries; i++) {
        videoEl = resolveSourceElement(payload.sourceElementId);
        if (videoEl) break;
        await new Promise((r) => setTimeout(r, retryDelay));
      }

      if (!videoEl) {
        console.error('[Party Stream] Video element not found after retries');
        return;
      }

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

          // Check if region is already normalized (all values between 0-1)
          // This happens when restoring from scene or unpinned window
          // A region is considered normalized if width and height are <= 1
          // (pixel coords would have width/height in hundreds or thousands)
          const isAlreadyNormalized =
            payload.region.width > 0 &&
            payload.region.width <= 1 &&
            payload.region.height > 0 &&
            payload.region.height <= 1;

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
          void safeRuntimeSendMessage({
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
          senderTrackMuted.set(payload.captureId, true);
        };

        videoTrack.onunmute = () => {
          senderTrackMuted.set(payload.captureId, false);
        };
      }

      const sender = new StreamSender(payload.captureId, payload.targetTabId);
      await sender.start(stream);

      activeSenders.set(payload.captureId, sender);
      if (payload.sourceElementId) {
        captureElementIds.set(payload.captureId, payload.sourceElementId);
      }
      syncKeepalive();
    }

    // ===== Refresh Stream (Source Side) =====

    async function handleRefreshStream(captureId: string) {
      const sender = activeSenders.get(captureId);
      if (!sender) {
        console.warn('[Party Stream] No active sender for captureId:', captureId);
        return;
      }

      const sourceElementId = captureElementIds.get(captureId);

      // renegotiate using existing local tracks first (no re-capture).
      // Re-capture on refresh is the main source of post-refresh silent-audio regressions.
      const restarted = await sender.restartPeerConnection();
      if (restarted) {
        return;
      }

      console.warn('[Party Stream] restartPeerConnection failed, falling back to recapture');

      // Re-find the video element
      const videoEl = resolveSourceElement(sourceElementId);
      if (!videoEl) {
        console.error('[Party Stream] Video element not found during refresh');
        return;
      }

      // Ensure the element is in an audible state while capturing. Even if the tab is browser-muted,
      // some sites behave differently based on element-level settings.
      let prevMuted: boolean | null = null;
      let prevVolume: number | null = null;
      if (videoEl instanceof HTMLVideoElement) {
        prevMuted = videoEl.muted;
        prevVolume = videoEl.volume;
        videoEl.muted = false;
        videoEl.volume = 1;
      }

      // Ensure video is playing
      if (videoEl instanceof HTMLVideoElement && videoEl.paused) {
        await videoEl.play().catch(() => {});
      }

      // Fallback: re-capture stream if restart path failed.
      const capturedStream = captureVideoStream(videoEl);
      if (!capturedStream) {
        console.error('[Party Stream] Failed to capture video stream during refresh');
        return;
      }

      if (videoEl instanceof HTMLVideoElement && prevMuted !== null && prevVolume !== null) {
        videoEl.muted = prevMuted;
        videoEl.volume = prevVolume;
      }

      // Replace the track
      const newVideoTrack = capturedStream.getVideoTracks()[0];
      if (newVideoTrack) {
        senderTrackMuted.set(captureId, newVideoTrack.muted);
        newVideoTrack.onmute = () => {
          senderTrackMuted.set(captureId, true);
        };
        newVideoTrack.onunmute = () => {
          senderTrackMuted.set(captureId, false);
        };
      }

      const hasNewAudioTrack = capturedStream.getAudioTracks().length > 0;
      const success = await sender.replaceTrack(capturedStream, {
        replaceAudio: hasNewAudioTrack,
        stopOldTracks: true,
      });
      if (!success) {
        console.error('[Party Stream] Failed to replace track');
      }
    }

    // ===== Receiver =====

    function handlePrepareReceiver(payload: { window: PipWindow; captureId: string }) {
      const pipWindow = payload.window;
      const streamId = payload.captureId;
      pipVolumes.set(pipWindow.id, pipWindow.volume ?? 0);
      pipStreamIds.set(pipWindow.id, streamId);

      const container = createPipOverlay({
        window: pipWindow,
        onClose: (id) => {
          handleClosePip(id);
          void safeRuntimeSendMessage({ type: 'CLOSE_PIP', payload: { pipId: id } });
        },
        onVolumeChange: (id, volume) => {
          pipVolumes.set(id, volume);
          void safeRuntimeSendMessage({ type: 'UPDATE_VOLUME', payload: { pipId: id, volume } });
          const cont = pipContainers.get(id);
          if (cont) {
            const vid = cont.querySelector('video');
            if (vid) {
              (vid as HTMLVideoElement).volume = volume / 100; // Convert 0-100 to 0-1
              (vid as HTMLVideoElement).muted = volume === 0;
            }
          }
        },
        onRefresh: (id) => {
          void safeRuntimeSendMessage({ type: 'REFRESH_STREAM', payload: { pipId: id } });
        },
        onPositionChange: (id, position) => {
          void safeRuntimeSendMessage({
            type: 'UPDATE_WINDOW_POSITION',
            payload: { pipId: id, position },
          });
        },
        onSizeChange: (id, size) => {
          void safeRuntimeSendMessage({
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
      overlayRoot.appendChild(container);

      const receiver = new StreamReceiver(streamId, pipWindow.sourceTabId);

      receiver.onTrack = (stream) => {
        const video = container.querySelector('video');
        const placeholder = container.querySelector('.ps-pip-placeholder') as HTMLElement;

        if (video) {
          // Preserve the current effective volume across refresh renegotiations.
          // (After refresh, ontrack fires again and we must NOT reset to the initial pipWindow.volume snapshot.)
          const hadStream = Boolean(video.srcObject);
          const prevVol01 = video.volume;
          const prevMuted = video.muted;

          video.srcObject = stream;
          const targetVol = hadStream
            ? Math.round(prevVol01 * 100)
            : (pipVolumes.get(pipWindow.id) ?? pipWindow.volume ?? 0);
          pipVolumes.set(pipWindow.id, targetVol);
          video.volume = targetVol / 100;
          // If we had a previous stream, keep muted state; otherwise derive from volume.
          video.muted = hadStream ? prevMuted : targetVol === 0;
          video.autoplay = true;
          video.playsInline = true;

          video.style.setProperty('display', 'block', 'important');
          if (placeholder) placeholder.style.setProperty('display', 'none', 'important');

          // Clear potential old styles (use important)
          video.style.setProperty('width', '', 'important');
          video.style.setProperty('height', '', 'important');
          video.style.setProperty('object-fit', '', 'important');

          video.onloadedmetadata = () => {
            // Use latest region (if PIP_UPDATED received)
            const latestRegion = pipRegions.get(pipWindow.id);
            if (latestRegion) {
              applyVideoCropping(video, container, latestRegion);
            }
          };

          playVideoSafely(video);
        }
      };

      activeReceivers.set(streamId, receiver);
    }

    // ===== Common Logic =====

    function handleClosePip(pipId: string) {
      const streamId = pipStreamIds.get(pipId);
      if (streamId) {
        const receiver = activeReceivers.get(streamId);
        if (receiver) {
          receiver.stop();
          activeReceivers.delete(streamId);
        }
        pipStreamIds.delete(pipId);
      }

      const container = pipContainers.get(pipId);
      if (container) {
        destroyPipOverlay(container);
        pipContainers.delete(pipId);
        pipVolumes.delete(pipId);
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
        void safeRuntimeSendMessage({
          type: 'REGION_SELECTED',
          payload: result,
        });
        showSuccess(i18n.global.t('home.regionSelectedSuccess'));
      }
    }

    // Show toast notification
    function showToast(message: string) {
      const toast = document.createElement('div');
      toast.className = 'ps-toast';
      toast.textContent = message;
      overlayRoot.appendChild(toast);
      setTimeout(() => toast.remove(), 3000);
    }
    function showSuccess(msg: string) {
      showToast(msg);
    }
  },
});
