import { ensureOverlayRoot } from '@/components/overlay-root';
import type { GenericMediaInfo, VideoQuickActionTarget } from '@/types';

const VIDEO_ID_ATTR = 'data-party-stream-video-id';
const MIN_WIDTH = 220;
const MIN_HEIGHT = 124;
const STABLE_MS = 800;
const SCAN_INTERVAL_MS = 1000;
const EDGE_PADDING = 12;
const BUTTON_SIZE = 34;
const BUTTON_INSET = 10;
const MENU_GAP = 8;

type QuickActionId = 'native-pip' | 'float' | 'select-region' | 'deploy' | 'hide-page';

interface QuickActionState {
  canNativePip: boolean;
  isSupported: boolean;
  deployableCount: number;
}

interface QuickActionLabels {
  nativePip: string;
  float: string;
  selectRegion: string;
  deploy: string;
  hideForPage: string;
}

interface VideoCandidateState {
  id: string;
  rectKey: string;
  stableSince: number;
}

interface QuickActionMenuItem {
  id: QuickActionId;
  label: string;
}

interface InitVideoQuickActionsOptions {
  labels: QuickActionLabels;
  getState: () => Promise<QuickActionState>;
  onNativePip: (target: VideoQuickActionTarget) => void | Promise<void>;
  onFloat: (target: VideoQuickActionTarget) => void | Promise<void>;
  onSelectRegion: () => void | Promise<void>;
  onDeploy: () => void | Promise<void>;
}

const candidateState = new WeakMap<HTMLVideoElement, VideoCandidateState>();
let nextVideoId = 1;

function isVideoElement(node: Element | null): node is HTMLVideoElement {
  return node instanceof HTMLVideoElement;
}

function getOrAssignVideoId(video: HTMLVideoElement): string {
  const existing = video.getAttribute(VIDEO_ID_ATTR);
  if (existing) return existing;

  const id = `ps-video-${nextVideoId++}`;
  video.setAttribute(VIDEO_ID_ATTR, id);
  return id;
}

export function findQuickActionVideoById(id: string): HTMLVideoElement | null {
  const node = document.querySelector(`video[${VIDEO_ID_ATTR}="${id}"]`);
  return node instanceof HTMLVideoElement ? node : null;
}

function getVisibleViewportRect(rect: DOMRect) {
  const left = Math.max(0, rect.left);
  const top = Math.max(0, rect.top);
  const right = Math.min(window.innerWidth, rect.right);
  const bottom = Math.min(window.innerHeight, rect.bottom);
  return {
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

function makeRectKey(rect: DOMRect): string {
  return [
    Math.round(rect.top),
    Math.round(rect.left),
    Math.round(rect.width),
    Math.round(rect.height),
  ].join(':');
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function simplifyHostname(hostname: string): string {
  return hostname.replace(/^www\./i, '').replace(/\.com$/i, '');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function simplifyTitle(title: string, platformCandidates: string[]): string {
  let nextTitle = title.trim();
  if (!nextTitle) return nextTitle;

  platformCandidates
    .map((candidate) => candidate.trim())
    .filter(Boolean)
    .forEach((candidate) => {
      const escaped = escapeRegExp(candidate);
      nextTitle = nextTitle.replace(new RegExp(`\\s*[-|_·•]+\\s*${escaped}\\s*$`, 'i'), '');
      nextTitle = nextTitle.replace(new RegExp(`\\s*${escaped}\\s*[-|_·•]+\\s*$`, 'i'), '');
      nextTitle = nextTitle.replace(new RegExp(`^${escaped}\\s*[-|_·•]+\\s*`, 'i'), '');
    });

  return nextTitle.trim();
}

function getMediaInfo(video: HTMLVideoElement): GenericMediaInfo {
  const hostname = window.location.hostname;
  const platformLabel = simplifyHostname(hostname);
  const rawLabel =
    video.getAttribute('aria-label') || video.getAttribute('title') || document.title || hostname;
  const streamerName =
    simplifyTitle(rawLabel, [hostname, platformLabel, platformLabel.toUpperCase()]) ||
    platformLabel;

  return {
    platformLabel,
    streamerName,
    roomUrl: window.location.href,
  };
}

function getVideoScore(video: HTMLVideoElement, largestArea: number): number {
  let score = 0;
  const rect = video.getBoundingClientRect();
  const area = rect.width * rect.height;

  if (!video.paused && !video.ended) score += 2;
  if (video.currentTime > 0.1) score += 1;
  if (Number.isFinite(video.duration) && video.duration >= 60) score += 1;
  if (!Number.isFinite(video.duration)) score += 1;
  if (video.controls) score += 1;
  if (largestArea > 0 && area >= largestArea * 0.45) score += 1;
  if (video.muted === false) score += 1;

  return score;
}

function isMeaningfulVideo(video: HTMLVideoElement, largestArea: number): boolean {
  const rect = video.getBoundingClientRect();
  const computed = window.getComputedStyle(video);
  const visibleViewport = getVisibleViewportRect(rect);
  const hasMediaReference = Boolean(video.currentSrc || video.srcObject || video.poster);

  if (rect.width < MIN_WIDTH || rect.height < MIN_HEIGHT) return false;
  if (visibleViewport.width <= 0 || visibleViewport.height <= 0) return false;
  if (computed.display === 'none' || computed.visibility === 'hidden') return false;
  if (parseFloat(computed.opacity || '1') < 0.05) return false;
  if (video.readyState < 2) return false;
  if (!hasMediaReference) return false;

  return getVideoScore(video, largestArea) >= 1;
}

function getHoveredVideo(
  event: PointerEvent,
  button: HTMLElement,
  menu: HTMLElement
): HTMLVideoElement | null {
  const path = event.composedPath();
  if (path.includes(button) || path.includes(menu)) {
    return null;
  }

  const elements = document.elementsFromPoint(event.clientX, event.clientY);
  for (const element of elements) {
    if (isVideoElement(element)) {
      return element;
    }
  }

  return null;
}

export function initVideoQuickActions(options: InitVideoQuickActionsOptions) {
  const overlayRoot = ensureOverlayRoot();
  const button = document.createElement('button');
  const menu = document.createElement('div');
  const logo = document.createElement('img');
  let activeVideo: HTMLVideoElement | null = null;
  let menuOpen = false;
  let hideForPage = false;
  let latestPointerEvent: PointerEvent | null = null;
  let scheduledPointerSync = 0;

  button.className = 'ps-video-action-trigger';
  button.type = 'button';
  logo.alt = 'Party Stream';
  logo.src = browser.runtime.getURL('logo-small.png' as never);
  button.replaceChildren(logo);
  button.style.display = 'none';

  menu.className = 'ps-video-action-menu';
  menu.style.display = 'none';

  overlayRoot.append(button, menu);

  function closeMenu() {
    menuOpen = false;
    menu.style.display = 'none';
    menu.innerHTML = '';
  }

  function hideButton() {
    if (!menuOpen) {
      button.style.display = 'none';
    }
    activeVideo = null;
  }

  function updatePositions(video: HTMLVideoElement) {
    const rect = video.getBoundingClientRect();
    const buttonLeft = clamp(
      rect.right - BUTTON_SIZE - BUTTON_INSET,
      EDGE_PADDING,
      window.innerWidth - BUTTON_SIZE - EDGE_PADDING
    );
    const buttonTop = clamp(
      rect.top + BUTTON_INSET,
      EDGE_PADDING,
      window.innerHeight - BUTTON_SIZE - EDGE_PADDING
    );

    button.style.top = `${buttonTop}px`;
    button.style.left = `${buttonLeft}px`;

    const menuWidth = Math.max(menu.offsetWidth, 184);
    const menuHeight = menu.offsetHeight;
    const alignedMenuLeft = clamp(
      buttonLeft + BUTTON_SIZE - menuWidth,
      EDGE_PADDING,
      window.innerWidth - menuWidth - EDGE_PADDING
    );
    const belowTop = buttonTop + BUTTON_SIZE + MENU_GAP;
    const aboveTop = buttonTop - menuHeight - MENU_GAP;
    const menuTop =
      menuHeight > 0 && belowTop + menuHeight > window.innerHeight - EDGE_PADDING
        ? Math.max(EDGE_PADDING, aboveTop)
        : clamp(
            belowTop,
            EDGE_PADDING,
            Math.max(EDGE_PADDING, window.innerHeight - menuHeight - EDGE_PADDING)
          );

    menu.style.top = `${menuTop}px`;
    menu.style.left = `${alignedMenuLeft}px`;
  }

  function getStableTarget(video: HTMLVideoElement): VideoQuickActionTarget | null {
    const rect = video.getBoundingClientRect();
    const largestArea = Array.from(document.querySelectorAll('video')).reduce((max, node) => {
      return node instanceof HTMLVideoElement
        ? Math.max(max, node.getBoundingClientRect().width * node.getBoundingClientRect().height)
        : max;
    }, 0);

    if (!isMeaningfulVideo(video, largestArea)) {
      candidateState.delete(video);
      return null;
    }

    const rectKey = makeRectKey(rect);
    const now = Date.now();
    const existing = candidateState.get(video);
    if (!existing || existing.rectKey !== rectKey) {
      const id = getOrAssignVideoId(video);
      candidateState.set(video, { id, rectKey, stableSince: now });
      return null;
    }

    if (now - existing.stableSince < STABLE_MS) {
      return null;
    }

    return {
      id: existing.id,
      aspectRatio:
        video.videoWidth > 0 && video.videoHeight > 0
          ? video.videoWidth / video.videoHeight
          : rect.width / rect.height,
      rect: {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      },
      mediaInfo: getMediaInfo(video),
    };
  }

  async function openMenuForVideo(video: HTMLVideoElement) {
    const target = getStableTarget(video);
    if (!target) return;

    const state = await options.getState();
    const nativeItems: QuickActionMenuItem[] = [];
    const standardItems: QuickActionMenuItem[] = [];
    const hideItems: QuickActionMenuItem[] = [
      { id: 'hide-page', label: options.labels.hideForPage },
    ];

    if (state.canNativePip) {
      nativeItems.push({ id: 'native-pip', label: options.labels.nativePip });
    }

    standardItems.push({ id: 'float', label: options.labels.float });

    if (state.isSupported) {
      standardItems.push({ id: 'select-region', label: options.labels.selectRegion });
    }

    if (state.deployableCount > 0) {
      standardItems.push({ id: 'deploy', label: options.labels.deploy });
    }

    const sections = [nativeItems, standardItems, hideItems].filter((items) => items.length > 0);

    menu.innerHTML = '';
    sections.forEach((section, sectionIndex) => {
      section.forEach((item) => {
        const buttonItem = document.createElement('button');
        buttonItem.type = 'button';
        buttonItem.className = 'ps-video-action-menu-item';
        buttonItem.textContent = item.label;
        buttonItem.addEventListener('click', async (event) => {
          event.stopPropagation();
          closeMenu();

          if (item.id === 'float') {
            await options.onFloat(target);
            return;
          }

          if (item.id === 'native-pip') {
            await options.onNativePip(target);
            return;
          }

          if (item.id === 'select-region') {
            await options.onSelectRegion();
            return;
          }

          if (item.id === 'deploy') {
            await options.onDeploy();
            return;
          }

          hideForPage = true;
          hideButton();
        });
        menu.appendChild(buttonItem);
      });

      if (sectionIndex < sections.length - 1) {
        const separator = document.createElement('div');
        separator.className = 'ps-video-action-separator';
        menu.appendChild(separator);
      }
    });

    menuOpen = true;
    menu.style.display = 'flex';
    updatePositions(video);
  }

  function syncHoveredVideo() {
    scheduledPointerSync = 0;

    if (hideForPage || !latestPointerEvent) {
      if (!menuOpen) hideButton();
      return;
    }

    const hoveredVideo = getHoveredVideo(latestPointerEvent, button, menu);
    if (!hoveredVideo) {
      if (!menuOpen) hideButton();
      return;
    }

    const target = getStableTarget(hoveredVideo);
    if (!target) {
      if (!menuOpen) hideButton();
      return;
    }

    activeVideo = hoveredVideo;
    button.style.display = 'flex';
    updatePositions(hoveredVideo);
  }

  function schedulePointerSync() {
    if (scheduledPointerSync) return;
    scheduledPointerSync = window.requestAnimationFrame(syncHoveredVideo);
  }

  function rescanVideos() {
    if (hideForPage) return;

    const videos = Array.from(document.querySelectorAll('video')).filter(
      (node): node is HTMLVideoElement => node instanceof HTMLVideoElement
    );
    const largestArea = videos.reduce((max, video) => {
      const rect = video.getBoundingClientRect();
      return Math.max(max, rect.width * rect.height);
    }, 0);

    videos.forEach((video) => {
      if (isMeaningfulVideo(video, largestArea)) {
        getOrAssignVideoId(video);
        return;
      }
      candidateState.delete(video);
    });

    if (activeVideo && !videos.includes(activeVideo)) {
      closeMenu();
      hideButton();
    } else if (activeVideo) {
      updatePositions(activeVideo);
    }
  }

  const mutationObserver = new MutationObserver(() => {
    rescanVideos();
    schedulePointerSync();
  });

  button.addEventListener('click', async (event) => {
    event.stopPropagation();
    if (!activeVideo) return;
    if (menuOpen) {
      closeMenu();
      return;
    }
    await openMenuForVideo(activeVideo);
  });

  document.addEventListener(
    'pointermove',
    (event) => {
      latestPointerEvent = event;
      schedulePointerSync();
    },
    true
  );

  document.addEventListener(
    'click',
    (event) => {
      const path = event.composedPath();
      if (path.includes(button) || path.includes(menu)) return;
      closeMenu();
      if (!activeVideo) hideButton();
    },
    true
  );

  window.addEventListener(
    'scroll',
    () => {
      if (activeVideo) {
        updatePositions(activeVideo);
      }
    },
    true
  );

  window.addEventListener('resize', () => {
    if (activeVideo) {
      updatePositions(activeVideo);
    }
    rescanVideos();
  });

  mutationObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src', 'style', 'class', 'poster'],
  });

  const intervalId = window.setInterval(rescanVideos, SCAN_INTERVAL_MS);
  rescanVideos();

  return {
    destroy() {
      window.clearInterval(intervalId);
      mutationObserver.disconnect();
      button.remove();
      menu.remove();
    },
  };
}
