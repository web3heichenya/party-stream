/**
 * PiP Overlay Component
 * PiP Overlay Component - Draggable and resizable floating video window
 */

import { h, render } from 'vue';
import type { Component } from 'vue';
import { Volume2, VolumeX, X } from 'lucide-vue-next';
import type { PipWindow } from '@/types';

// Platform Icons
import iconBilibili from '@/assets/icons/bilibili.png';
import iconDouyu from '@/assets/icons/douyu.png';
import iconHuya from '@/assets/icons/huya.png';

// Helper to get platform icon URL
function getPlatformIconUrl(platform?: string): string | undefined {
  if (!platform) return undefined;
  switch (platform.toLowerCase()) {
    case 'bilibili':
      return iconBilibili;
    case 'douyu':
      return iconDouyu;
    case 'huya':
      return iconHuya;
    default:
      return undefined;
  }
}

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
  unmuted: getIconHtml(Volume2),
  close: getIconHtml(X),
};

interface PipOverlayOptions {
  window: PipWindow;
  videoStream?: MediaStream;
  onClose: (id: string) => void;
  onMuteToggle: (id: string) => void;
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
    onMuteToggle,
    onPositionChange,
    onSizeChange,
  } = options;
  const { id, streamerInfo, position, size, isMuted } = pipWindow;
  const platformIconUrl = getPlatformIconUrl(streamerInfo.platform);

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
        <button class="ps-pip-btn--mute" title="切换静音">
          ${isMuted ? ICONS.muted : ICONS.unmuted}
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
  const muteBtn = container.querySelector('.ps-pip-btn--mute') as HTMLButtonElement;
  const closeBtn = container.querySelector('.ps-pip-btn--close') as HTMLButtonElement;
  const controls = container.querySelector('.ps-pip-controls') as HTMLElement;
  const resizeHandle = container.querySelector('.ps-pip-resize-handle') as HTMLElement;

  // Set video stream or show placeholder
  if (videoStream) {
    video.srcObject = videoStream;
    video.muted = isMuted;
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

  // Size constraints (dynamic aspect ratio from user's selected region)
  const ASPECT_RATIO = pipWindow.region.width / pipWindow.region.height;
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

  muteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    onMuteToggle(id);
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
  updates: Partial<Pick<PipWindow, 'isMuted' | 'position' | 'size' | 'isVisible'>>
): void {
  if (updates.isMuted !== undefined) {
    const video = container.querySelector('video') as HTMLVideoElement;
    const muteBtn = container.querySelector('.ps-pip-btn--mute') as HTMLButtonElement;

    video.muted = updates.isMuted;

    // Toggle Muted State classes
    if (updates.isMuted) {
      muteBtn.classList.add('text-destructive'); // Optional style for muted button
    } else {
      muteBtn.classList.remove('text-destructive');
    }

    muteBtn.innerHTML = updates.isMuted ? ICONS.muted : ICONS.unmuted;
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
