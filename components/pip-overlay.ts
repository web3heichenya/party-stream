/**
 * PiP Overlay Component
 * PiP Overlay Component - Draggable and resizable floating video window
 */

import { h, render } from 'vue';
import type { Component } from 'vue';
import { Volume2, VolumeX, Volume1, X, RefreshCw } from 'lucide-vue-next';
import type { PipWindow } from '@/types';
import { getPlatformIcon } from '@/lib/utils';

// Helper to render Vue icon component to SVG string
function getIconHtml(icon: Component, className: string = 'w-4 h-4') {
  const div = document.createElement('div');
  // Create vnode with props
  const vnode = h(icon, {
    class: className,
    strokeWidth: 2,
    // Lucide icons are 24x24 by default
  });
  render(vnode, div);
  return div.innerHTML;
}

// SVG Icons (Generated from Lucide Vue Components)
const ICONS = {
  muted: getIconHtml(VolumeX),
  volumeLow: getIconHtml(Volume1),
  volumeHigh: getIconHtml(Volume2),
  close: getIconHtml(X),
  refresh: getIconHtml(RefreshCw),
};

interface PipOverlayOptions {
  window: PipWindow;
  videoStream?: MediaStream;
  onClose: (id: string) => void;
  onVolumeChange: (id: string, volume: number) => void;
  onRefresh: (id: string) => void;
  onPositionChange: (id: string, position: { x: number; y: number }) => void;
  onSizeChange: (id: string, size: { width: number; height: number }) => void;
}

/**
 * Create PiP Overlay
 */
export function createPipOverlay(options: PipOverlayOptions): HTMLElement {
  const {
    window: pipWindow,
    videoStream,
    onClose,
    onVolumeChange,
    onRefresh,
    onPositionChange,
    onSizeChange,
  } = options;
  const { id, streamerInfo, position, size, volume = 0 } = pipWindow;
  const isMuted = volume === 0; // Derive muted state from volume
  const platformIconUrl = getPlatformIcon(streamerInfo.platform);

  // Create container
  const container = document.createElement('div');
  // All styles are defined in content.css via [data-pip-id] selector
  container.className = 'ps-pip-container';
  container.dataset.pipId = id;
  if (isMuted) {
    container.classList.add('is-muted'); // Keep a state class if needed, or just handle via UI updates
  }

  // Set initial position and size
  container.style.left = `${position.x}px`;
  container.style.top = `${position.y}px`;
  container.style.width = `${size.width}px`;
  container.style.height = `${size.height}px`;

  // Build HTML - Using ps-* classes defined in content.css
  container.innerHTML = `
    <video autoplay playsinline></video>
    
    <div class="ps-pip-placeholder">
      <div>📺</div>
      <div>${streamerInfo.streamerName}</div>
      <div>${streamerInfo.platformLabel}</div>
    </div>
    
    <!-- Controls: Top Bar -->
    <div class="ps-pip-controls">
      <div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1;">
        ${platformIconUrl ? `<img src="${platformIconUrl}" style="width:16px;height:16px;border-radius:2px;object-fit:cover;" alt="${streamerInfo.platformLabel}" />` : `<span style="padding:2px 6px;background:var(--ps-primary);color:var(--ps-primary-foreground);font-size:10px;font-weight:500;border-radius:4px;white-space:nowrap;">${streamerInfo.platformLabel}</span>`}
        <span style="font-size:12px;color:white;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${streamerInfo.streamerName}</span>
      </div>
      <div class="ps-pip-buttons">
        <div class="ps-pip-volume-container">
          <button class="ps-pip-btn--volume" title="音量">
            ${isMuted ? ICONS.muted : volume < 0.5 ? ICONS.volumeLow : ICONS.volumeHigh}
          </button>
          <div class="ps-pip-volume-slider-wrapper">
            <input type="range" class="ps-pip-volume-slider" min="0" max="100" value="${isMuted ? 0 : Math.round(volume * 100)}" />
          </div>
        </div>
        <button class="ps-pip-btn--refresh" title="刷新视频流">
          ${ICONS.refresh}
        </button>
        <button class="ps-pip-btn--close" title="关闭">
          ${ICONS.close}
        </button>
      </div>
    </div>
    
    <!-- Resize Handle (Bottom Right) -->
    <div class="ps-pip-resize-handle"></div>
  `;

  // Get element references
  const video = container.querySelector('video') as HTMLVideoElement;
  const placeholder = container.querySelector('.ps-pip-placeholder') as HTMLElement;
  const volumeBtn = container.querySelector('.ps-pip-btn--volume') as HTMLButtonElement;
  const volumeSlider = container.querySelector('.ps-pip-volume-slider') as HTMLInputElement;
  const refreshBtn = container.querySelector('.ps-pip-btn--refresh') as HTMLButtonElement;
  const closeBtn = container.querySelector('.ps-pip-btn--close') as HTMLButtonElement;
  const controls = container.querySelector('.ps-pip-controls') as HTMLElement;
  const resizeHandle = container.querySelector('.ps-pip-resize-handle') as HTMLElement;

  // Set video stream or show placeholder
  if (videoStream) {
    video.srcObject = videoStream;
    video.muted = isMuted;
    video.volume = volume;
    video.style.setProperty('display', 'block', 'important');
    placeholder.style.setProperty('display', 'none', 'important');
  } else {
    // Show placeholder when no video stream
    video.style.setProperty('display', 'none', 'important');
    placeholder.style.setProperty('display', 'flex', 'important');
  }

  // ===== Drag Logic =====
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let initialLeft = 0;
  let initialTop = 0;

  function startDrag(e: MouseEvent) {
    if ((e.target as HTMLElement).closest('.ps-pip-buttons')) return;

    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    initialLeft = container.offsetLeft;
    initialTop = container.offsetTop;

    container.classList.add('opacity-90', 'cursor-grabbing');
    controls.classList.add('cursor-grabbing');
    document.addEventListener('mousemove', onDrag);
    document.addEventListener('mouseup', stopDrag);
  }

  function onDrag(e: MouseEvent) {
    if (!isDragging) return;

    const deltaX = e.clientX - dragStartX;
    const deltaY = e.clientY - dragStartY;

    const newLeft = Math.max(
      0,
      Math.min(window.innerWidth - container.offsetWidth, initialLeft + deltaX)
    );
    const newTop = Math.max(
      0,
      Math.min(window.innerHeight - container.offsetHeight, initialTop + deltaY)
    );

    container.style.left = `${newLeft}px`;
    container.style.top = `${newTop}px`;
  }

  function stopDrag() {
    if (!isDragging) return;
    isDragging = false;

    container.classList.remove('opacity-90', 'cursor-grabbing');
    controls.classList.remove('cursor-grabbing');
    document.removeEventListener('mousemove', onDrag);
    document.removeEventListener('mouseup', stopDrag);

    onPositionChange(id, {
      x: container.offsetLeft,
      y: container.offsetTop,
    });
  }

  controls.addEventListener('mousedown', startDrag);

  // ===== Resize Logic =====
  let isResizing = false;
  let resizeStartX = 0;
  let resizeStartWidth = 0;

  // Size constraints (use initial window size for aspect ratio)
  const ASPECT_RATIO = size.width / size.height;
  const MIN_WIDTH = 200;
  const MAX_WIDTH = 800;

  function startResize(e: MouseEvent) {
    e.stopPropagation();
    isResizing = true;
    resizeStartX = e.clientX;
    resizeStartWidth = container.offsetWidth;

    container.classList.add('cursor-nwse-resize');
    document.addEventListener('mousemove', onResize);
    document.addEventListener('mouseup', stopResize);
  }

  function onResize(e: MouseEvent) {
    if (!isResizing) return;

    const deltaX = e.clientX - resizeStartX;

    // Calculate new width with constraints
    let newWidth = resizeStartWidth + deltaX;
    newWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, newWidth));

    // Maintain aspect ratio
    let newHeight = newWidth / ASPECT_RATIO;

    // Viewport boundary checks
    const maxViewportWidth = window.innerWidth - container.offsetLeft;
    const maxViewportHeight = window.innerHeight - container.offsetTop;

    if (newWidth > maxViewportWidth) {
      newWidth = maxViewportWidth;
      newHeight = newWidth / ASPECT_RATIO;
    }
    if (newHeight > maxViewportHeight) {
      newHeight = maxViewportHeight;
      newWidth = newHeight * ASPECT_RATIO;
    }

    // Ensure min constraints after viewport adjustment
    if (newWidth < MIN_WIDTH) {
      newWidth = MIN_WIDTH;
      newHeight = newWidth / ASPECT_RATIO;
    }

    container.style.width = `${newWidth}px`;
    container.style.height = `${newHeight}px`;
  }

  function stopResize() {
    if (!isResizing) return;
    isResizing = false;

    container.classList.remove('cursor-nwse-resize');
    document.removeEventListener('mousemove', onResize);
    document.removeEventListener('mouseup', stopResize);

    onSizeChange(id, {
      width: container.offsetWidth,
      height: container.offsetHeight,
    });
  }

  resizeHandle.addEventListener('mousedown', startResize);

  // ===== Button Events =====

  // Volume button click: Toggle slider visibility
  volumeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const volumeContainer = container.querySelector('.ps-pip-volume-container') as HTMLElement;
    const isShowing = volumeContainer.classList.contains('show-slider');

    if (isShowing) {
      closeSlider();
    } else {
      openSlider();
    }
  });

  function openSlider() {
    const volumeContainer = container.querySelector('.ps-pip-volume-container') as HTMLElement;
    volumeContainer.classList.add('show-slider');
    // Add one-time click listener to document to close when clicking outside
    // Delay slightly to avoid immediate trigger from the current click
    setTimeout(() => {
      document.addEventListener('click', onDocumentClick);
    }, 0);
  }

  function closeSlider() {
    const volumeContainer = container.querySelector('.ps-pip-volume-container') as HTMLElement;
    if (volumeContainer) {
      volumeContainer.classList.remove('show-slider');
    }
    document.removeEventListener('click', onDocumentClick);
  }

  function onDocumentClick(e: MouseEvent) {
    const volumeContainer = container.querySelector('.ps-pip-volume-container') as HTMLElement;
    if (volumeContainer && !volumeContainer.contains(e.target as Node)) {
      closeSlider();
    }
  }
  // Volume slider change
  volumeSlider.addEventListener('input', (e) => {
    e.stopPropagation();
    const value = parseInt((e.target as HTMLInputElement).value, 10) / 100;

    // Update video volume and muted state immediately
    video.volume = value;
    video.muted = value === 0;

    // Update button icon immediately
    if (value === 0) {
      volumeBtn.innerHTML = ICONS.muted;
    } else if (value < 0.5) {
      volumeBtn.innerHTML = ICONS.volumeLow;
    } else {
      volumeBtn.innerHTML = ICONS.volumeHigh;
    }

    // Notify parent about volume change
    onVolumeChange(id, value);
  });

  // Prevent slider from triggering drag
  volumeSlider.addEventListener('mousedown', (e) => {
    e.stopPropagation();
  });

  refreshBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    onRefresh(id);
  });

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClose(id);
  });

  return container;
}

/**
 * Update PiP Overlay State
 */
export function updatePipOverlay(
  container: HTMLElement,
  updates: Partial<Pick<PipWindow, 'volume' | 'position' | 'size' | 'isVisible'>>
): void {
  if (updates.volume !== undefined) {
    const video = container.querySelector('video') as HTMLVideoElement;
    const volumeBtn = container.querySelector('.ps-pip-btn--volume') as HTMLButtonElement;
    const volumeSlider = container.querySelector('.ps-pip-volume-slider') as HTMLInputElement;
    const isMuted = updates.volume === 0;

    video.muted = isMuted;
    video.volume = updates.volume;
    volumeSlider.value = String(Math.round(updates.volume * 100));

    volumeBtn.innerHTML = isMuted
      ? ICONS.muted
      : updates.volume < 0.5
        ? ICONS.volumeLow
        : ICONS.volumeHigh;
  }

  if (updates.position) {
    container.style.left = `${updates.position.x}px`;
    container.style.top = `${updates.position.y}px`;
  }

  if (updates.size) {
    container.style.width = `${updates.size.width}px`;
    container.style.height = `${updates.size.height}px`;
  }

  if (updates.isVisible !== undefined) {
    container.style.display = updates.isVisible ? 'block' : 'none';
  }
}

/**
 * Set PiP Overlay Video Stream
 */
export function setPipVideoStream(container: HTMLElement, stream: MediaStream): void {
  const video = container.querySelector('video') as HTMLVideoElement;
  const placeholder = container.querySelector('.ps-pip-placeholder') as HTMLElement;

  video.srcObject = stream;
  video.style.setProperty('display', 'block', 'important');
  if (placeholder) placeholder.style.setProperty('display', 'none', 'important');
}

/**
 * Destroy PiP Overlay
 */
export function destroyPipOverlay(container: HTMLElement): void {
  const video = container.querySelector('video') as HTMLVideoElement;
  if (video.srcObject) {
    const stream = video.srcObject as MediaStream;
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  }
  container.remove();
}
