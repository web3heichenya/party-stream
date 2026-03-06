/**
 * Region Selector Component
 * Region Selector Component - Allows users to select stream area
 */

import type { RegionSelectorResult } from '@/types';
import { getStreamerInfo } from '@/services/info-capture/factory';
import { findMainVideoElement } from '@/services/dom-capture';
import { ensureOverlayRoot, findOverlayRoot } from '@/components/overlay-root';

// Re-export for backward compatibility
export type { RegionSelectorResult };

/**
 * Create Region Selector
 */
// Update interface
export interface RegionSelectorOptions {
  i18n?: {
    hintText: string;
  };
}

/**
 * Create Region Selector
 */
export function createRegionSelector(
  options: RegionSelectorOptions = {}
): Promise<RegionSelectorResult | null> {
  return new Promise((resolve) => {
    destroyRegionSelector();

    const streamerInfo = getStreamerInfo();
    const { i18n } = options;
    const overlayRoot = ensureOverlayRoot();

    // ===== Video Bounds Detection =====
    const videoEl = findMainVideoElement();
    let videoBounds: DOMRect | null = null;

    if (videoEl) {
      // Compute actual video content area (handles object-fit: contain black bars)
      videoBounds = computeVideoContentRect(videoEl);
      // Intentionally quiet by default; this can spam when users reselect regions.
    } else {
      console.warn('[Region Selector] No video element found, selection unrestricted');
    }

    // Helper: Compute video content rect (excluding black bars from object-fit: contain)
    function computeVideoContentRect(video: HTMLVideoElement | HTMLCanvasElement): DOMRect {
      const rect = video.getBoundingClientRect();

      if (video instanceof HTMLCanvasElement) {
        return rect;
      }

      const style = window.getComputedStyle(video);
      const objectFit = style.objectFit || 'contain';
      const videoRatio = video.videoWidth / video.videoHeight;
      const elementRatio = rect.width / rect.height;

      let width = rect.width;
      let height = rect.height;
      let x = rect.left;
      let y = rect.top;

      if (objectFit === 'contain' && videoRatio && elementRatio) {
        if (videoRatio > elementRatio) {
          // Video wider than container, letterboxing top/bottom
          height = width / videoRatio;
          y += (rect.height - height) / 2;
        } else {
          // Video taller than container, pillarboxing left/right
          width = height * videoRatio;
          x += (rect.width - width) / 2;
        }
      }
      // For 'fill', 'cover', 'none', 'scale-down' - use full rect
      return new DOMRect(x, y, width, height);
    }

    // Helper: Clamp coordinates to video bounds
    function clampToVideoBounds(px: number, py: number): { x: number; y: number } {
      if (!videoBounds) return { x: px, y: py };
      return {
        x: Math.max(videoBounds.left, Math.min(videoBounds.right, px)),
        y: Math.max(videoBounds.top, Math.min(videoBounds.bottom, py)),
      };
    }

    // Helper: Clamp rect to video bounds
    function clampRectToVideoBounds(rect: { x: number; y: number; width: number; height: number }) {
      if (!videoBounds) return rect;

      let { x, y, width, height } = rect;

      // Clamp position
      x = Math.max(videoBounds.left, x);
      y = Math.max(videoBounds.top, y);

      // Clamp size to not exceed video bounds
      width = Math.min(width, videoBounds.right - x);
      height = Math.min(height, videoBounds.bottom - y);

      return { x, y, width: Math.max(0, width), height: Math.max(0, height) };
    }

    // State
    let interactionMode: 'draw' | 'move' | 'resize' | 'idle' = 'idle';
    let resizeHandle: string | null = null;
    let startX = 0;
    let startY = 0;
    // Record initial box model state
    let initialRect = { x: 0, y: 0, width: 0, height: 0 };
    let currentRect = { x: 0, y: 0, width: 0, height: 0 };

    // ===== DOM Elements =====
    const overlay = document.createElement('div');
    // All base styles defined in content.css via .ps-selector-overlay
    overlay.className = 'ps-selector-overlay';
    overlay.style.cursor = 'crosshair';

    // Selection Box
    const selectionBox = document.createElement('div');
    // Styles defined in content.css via .ps-selector-box
    selectionBox.className = 'ps-selector-box';
    selectionBox.style.display = 'none';
    // Box Shadow hack for dimming outside
    selectionBox.style.boxShadow = '0 0 0 9999px rgba(0, 0, 0, 0.6)';
    selectionBox.style.backgroundColor = 'transparent'; // Transparent inside

    // Unified Toolbar
    // Contains: Size Info | Cancel Button | Confirm Button
    const toolbar = document.createElement('div');
    // Styles defined in content.css via .ps-selector-toolbar (+ inline fallback)
    toolbar.className = 'ps-selector-toolbar';
    toolbar.style.display = 'none';

    // Lucide Icons (Standard Stroke 2, 20px)
    // Using inline style to override platform CSS (e.g., Douyu's svg[fill="none"] { stroke-width: 0; })
    // Check - Green color
    const checkIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" style="fill:none;stroke:#22c55e;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;"><polyline points="20 6 9 17 4 12"/></svg>`;
    // Close (X) - Muted gray color
    const closeIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" style="fill:none;stroke:#6b7280;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;"><path d="M18 6 6 18"/><path d="M6 6 18 18"/></svg>`;

    toolbar.innerHTML = `
      <!-- Size Info -->
      <div class="ps-selector-size">
        0 x 0
      </div>
      
      <!-- Actions -->
      <div style="display:flex;align-items:center;gap:4px;padding-left:8px;">
        <button class="ps-selector-cancel" title="Cancel">
          ${closeIcon}
        </button>
        <button class="ps-selector-confirm" title="Confirm">
          ${checkIcon}
        </button>
      </div>
    `;

    const sizeEl = toolbar.querySelector('.ps-selector-size') as HTMLElement;

    // 8 Resize Handles
    const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((pos) => {
      const el = document.createElement('div');
      // Styles defined in content.css via .ps-selector-handle
      el.className = 'ps-selector-handle';
      el.style.display = 'none';
      el.dataset.handle = pos;

      // Cursor style
      let cursor = 'default';
      if (['nw', 'se'].includes(pos)) cursor = 'nwse-resize';
      else if (['ne', 'sw'].includes(pos)) cursor = 'nesw-resize';
      else if (['n', 's'].includes(pos)) cursor = 'ns-resize';
      else if (['e', 'w'].includes(pos)) cursor = 'ew-resize';
      el.style.cursor = cursor;

      // Positioning styles
      const offset = '-5px';
      switch (pos) {
        case 'nw':
          el.style.top = offset;
          el.style.left = offset;
          break;
        case 'n':
          el.style.top = offset;
          el.style.left = 'calc(50% - 4px)';
          break;
        case 'ne':
          el.style.top = offset;
          el.style.right = offset;
          break;
        case 'e':
          el.style.top = 'calc(50% - 4px)';
          el.style.right = offset;
          break;
        case 'se':
          el.style.bottom = offset;
          el.style.right = offset;
          break;
        case 's':
          el.style.bottom = offset;
          el.style.left = 'calc(50% - 4px)';
          break;
        case 'sw':
          el.style.bottom = offset;
          el.style.left = offset;
          break;
        case 'w':
          el.style.top = 'calc(50% - 4px)';
          el.style.left = offset;
          break;
      }
      return el;
    });

    // Hint Text
    const hint = document.createElement('div');
    // Styles defined in content.css via .ps-selector-hint
    hint.className = 'ps-selector-hint';
    hint.textContent = i18n?.hintText || 'Drag to select stream area';

    // Assemble DOM
    handles.forEach((h) => selectionBox.appendChild(h));
    selectionBox.appendChild(toolbar);
    overlay.appendChild(selectionBox);
    overlay.appendChild(hint);
    overlayRoot.appendChild(overlay);

    // ===== Logic Functions =====

    function updateBox() {
      const { x, y, width, height } = currentRect;
      selectionBox.style.left = `${x}px`;
      selectionBox.style.top = `${y}px`;
      selectionBox.style.width = `${width}px`;
      selectionBox.style.height = `${height}px`;

      if (sizeEl) {
        sizeEl.textContent = `${Math.round(width)} × ${Math.round(height)}`;
      }

      // Position Toolbar
      const spaceBelow = window.innerHeight - (y + height);
      if (spaceBelow < 50) {
        // Place above (Bottom Right corner anchored)
        toolbar.style.top = 'auto'; // clear
        toolbar.style.bottom = '100%';
        toolbar.style.right = '0';
        toolbar.style.left = 'auto';
        toolbar.style.marginTop = '0';
        toolbar.style.marginBottom = '8px';
      } else {
        // Place below (Top Right corner anchored to Bottom Right)
        toolbar.style.bottom = 'auto'; // clear
        toolbar.style.top = '100%';
        toolbar.style.right = '0';
        toolbar.style.left = 'auto';
        toolbar.style.marginTop = '8px';
        toolbar.style.marginBottom = '0';
      }
    }

    function cleanup() {
      overlay.remove();
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousemove', onMouseMove, { capture: true });
      window.removeEventListener('mouseup', onMouseUp, { capture: true });
    }

    function confirmSelection() {
      if (currentRect.width > 20 && currentRect.height > 20) {
        cleanup();
        resolve({ region: currentRect, streamerInfo });
      }
    }

    function cancelSelection() {
      cleanup();
      resolve(null);
    }

    function showUI(show: boolean) {
      if (show) {
        toolbar.style.display = 'flex';
        handles.forEach((h) => {
          h.style.display = 'block';
        });
      } else {
        toolbar.style.display = 'none';
        handles.forEach((h) => {
          h.style.display = 'none';
        });
      }
    }

    // ===== Event Handling =====

    overlay.addEventListener('mousedown', (e) => {
      // Prevent default to stop page from intercepting events
      e.preventDefault();
      // Ignore right clicks
      if (e.button !== 0) return;

      const target = e.target as HTMLElement;

      startX = e.clientX;
      startY = e.clientY;
      initialRect = { ...currentRect };

      // Case 1: Clicked on a Resize Handle
      if (target.classList.contains('ps-selector-handle')) {
        interactionMode = 'resize';
        resizeHandle = target.dataset.handle || null;
        e.stopPropagation();
        return;
      }

      // Case 2: Clicked Actions/Toolbar -> Handled by their own listeners (propagation stopped)
      if (toolbar.contains(target)) return;

      // Case 3: Clicked Inside Box (Move)
      if (selectionBox.contains(target) || target === selectionBox) {
        interactionMode = 'move';
        overlay.style.cursor = 'move';
        e.stopPropagation();
        return;
      }

      // Case 4: Clicked Outside (Draw New)
      // Check if click is within video bounds
      if (videoBounds) {
        const clamped = clampToVideoBounds(startX, startY);
        if (clamped.x !== startX || clamped.y !== startY) {
          // Click is outside video area, don't start drawing
          return;
        }
      }

      interactionMode = 'draw';
      overlay.style.cursor = 'crosshair';

      // Reset Box
      overlay.style.backgroundColor = 'transparent';

      selectionBox.style.display = 'block';
      showUI(false);
      hint.style.opacity = '0';

      currentRect = { x: startX, y: startY, width: 0, height: 0 };
      updateBox();
    });

    const onMouseMove = (e: MouseEvent) => {
      if (interactionMode === 'idle') return;

      const clientX = e.clientX;
      const clientY = e.clientY;

      if (interactionMode === 'draw') {
        // Clamp end point to video bounds
        const clamped = clampToVideoBounds(clientX, clientY);
        const width = Math.abs(clamped.x - startX);
        const height = Math.abs(clamped.y - startY);
        const left = Math.min(startX, clamped.x);
        const top = Math.min(startY, clamped.y);
        currentRect = { x: left, y: top, width, height };
        updateBox();
      } else if (interactionMode === 'move') {
        const dx = clientX - startX;
        const dy = clientY - startY;
        let newRect = {
          x: initialRect.x + dx,
          y: initialRect.y + dy,
          width: initialRect.width,
          height: initialRect.height,
        };
        // Clamp entire rect to video bounds
        newRect = clampRectToVideoBounds(newRect);
        // Ensure width/height don't change when clamping position
        if (videoBounds) {
          if (newRect.x + initialRect.width > videoBounds.right) {
            newRect.x = videoBounds.right - initialRect.width;
          }
          if (newRect.y + initialRect.height > videoBounds.bottom) {
            newRect.y = videoBounds.bottom - initialRect.height;
          }
        }
        currentRect.x = newRect.x;
        currentRect.y = newRect.y;
        updateBox();
      } else if (interactionMode === 'resize' && resizeHandle) {
        let newX = initialRect.x;
        let newY = initialRect.y;
        let newW = initialRect.width;
        let newH = initialRect.height;

        const dx = clientX - startX;
        const dy = clientY - startY;

        if (resizeHandle.includes('e')) newW = initialRect.width + dx;
        if (resizeHandle.includes('w')) {
          newX = initialRect.x + dx;
          newW = initialRect.width - dx;
        }
        if (resizeHandle.includes('s')) newH = initialRect.height + dy;
        if (resizeHandle.includes('n')) {
          newY = initialRect.y + dy;
          newH = initialRect.height - dy;
        }

        if (newW < 0) {
          newW = Math.abs(newW);
          newX = newX - newW;
        }
        if (newH < 0) {
          newH = Math.abs(newH);
          newY = newY - newH;
        }

        currentRect = clampRectToVideoBounds({ x: newX, y: newY, width: newW, height: newH });
        updateBox();
      }
    };
    // Use capture phase to intercept events before page handlers
    window.addEventListener('mousemove', onMouseMove, { capture: true });

    const onMouseUp = () => {
      if (interactionMode === 'idle') return;
      interactionMode = 'idle';
      overlay.style.cursor = 'crosshair';

      if (currentRect.width > 20 && currentRect.height > 20) {
        showUI(true);
      } else {
        selectionBox.style.display = 'none';
        overlay.style.backgroundColor = 'rgba(0, 0, 0, 0.6)';
        hint.style.opacity = '1';
      }
    };
    // Use capture phase to intercept events before page handlers
    window.addEventListener('mouseup', onMouseUp, { capture: true });

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') cancelSelection();
      if (e.key === 'Enter') confirmSelection();
    }
    document.addEventListener('keydown', handleKeyDown);

    // Button Listeners
    const cancelBtn = toolbar.querySelector('.ps-selector-cancel');
    const confirmBtn = toolbar.querySelector('.ps-selector-confirm');

    cancelBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      cancelSelection();
    });
    confirmBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      confirmSelection();
    });

    // Stop propagation on toolbar
    toolbar.addEventListener('mousedown', (e) => e.stopPropagation());
  });
}

/**
 * Destroy existing selector
 */
export function destroyRegionSelector(): void {
  const existing = findOverlayRoot()?.querySelector('.ps-selector-overlay');
  existing?.remove();
}
