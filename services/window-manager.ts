/**
 * Window Manager
 * Manage PiP window creation, layout and lifecycle
 */

import type { PipWindow, CaptureRegion, LayoutTemplate } from '@/types';

// Re-export types for backward compatibility
export type { PipWindow, CaptureRegion, LayoutTemplate };

// Max Windows
const MAX_WINDOWS = 10;

/**
 * Window Manager Class
 */
class WindowManager {
  private windows: Map<string, PipWindow> = new Map();
  private listeners: Set<(windows: PipWindow[]) => void> = new Set();

  /**
   * Generate unique window ID
   */
  generateId(): string {
    return `pip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  /**
   * Get all windows
   */
  getWindows(): PipWindow[] {
    return Array.from(this.windows.values());
  }

  /**
   * Get windows for specific target tab
   */
  getWindowsByTargetTab(targetTabId: number): PipWindow[] {
    return this.getWindows().filter((w) => w.targetTabId === targetTabId);
  }

  /**
   * Get window count
   */
  getWindowCount(): number {
    return this.windows.size;
  }

  /**
   * Check if new window can be added
   */
  canAddWindow(): boolean {
    return this.windows.size < MAX_WINDOWS;
  }

  /**
   * Add new window
   */
  addWindow(window: Omit<PipWindow, 'id' | 'createdAt'>): PipWindow | null {
    if (!this.canAddWindow()) {
      console.warn(`[WindowManager] Max windows reached (${MAX_WINDOWS})`);
      return null;
    }

    const newWindow: PipWindow = {
      ...window,
      id: this.generateId(),
      createdAt: Date.now(),
    };

    this.windows.set(newWindow.id, newWindow);
    this.notifyListeners();
    return newWindow;
  }

  /**
   * Update window
   */
  updateWindow(id: string, updates: Partial<PipWindow>): boolean {
    const window = this.windows.get(id);
    if (!window) return false;

    const updatedWindow = { ...window, ...updates, id }; // Keep ID unchanged
    this.windows.set(id, updatedWindow);
    this.notifyListeners();
    return true;
  }

  /**
   * Remove window
   */
  removeWindow(id: string): boolean {
    const success = this.windows.delete(id);
    if (success) {
      this.notifyListeners();
    }
    return success;
  }

  /**
   * Remove all windows
   */
  clearWindows(): void {
    this.windows.clear();
    this.notifyListeners();
  }

  /**
   * Toggle window mute state (toggles volume between 0 and previous value or default 1)
   */
  toggleMute(id: string): boolean {
    const window = this.windows.get(id);
    if (!window) return false;

    // Toggle: if volume is 0, set to 1; otherwise set to 0
    const newVolume = window.volume === 0 ? 100 : 0;
    return this.updateWindow(id, { volume: newVolume });
  }

  /**
   * Global mute/unmute (sets volume to 0 or 1)
   */
  setAllMuted(muted: boolean): void {
    const targetVolume = muted ? 0 : 100;
    for (const [id] of this.windows) {
      this.updateWindow(id, { volume: targetVolume });
    }
  }

  /**
   * Subscribe to window changes
   */
  subscribe(listener: (windows: PipWindow[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Notify all listeners
   */
  private notifyListeners(): void {
    const windows = this.getWindows();
    this.listeners.forEach((listener) => listener(windows));
  }

  /**
   * Serialize to JSON (for storage)
   */
  toJSON(): PipWindow[] {
    return this.getWindows();
  }

  /**
   * Restore from JSON
   */
  fromJSON(data: PipWindow[]): void {
    this.windows.clear();
    data.forEach((window) => {
      this.windows.set(window.id, window);
    });
    this.notifyListeners();
  }
  /**
   * Calculate grid position for a new window
   */
  getGridPosition(
    index: number,
    viewport: { width: number; height: number },
    windowSize: { width: number; height: number }
  ): { x: number; y: number } {
    const gap = 20; // Gap between windows
    const margin = 50; // Initial margin from top-left

    // Calculate how many columns can fit in the viewport width
    // ensuring we have at least 1 column
    const availableWidth = viewport.width - margin * 2;
    const columns = Math.max(1, Math.floor(availableWidth / (windowSize.width + gap)));

    // Calculate row and column index
    const colIndex = index % columns;
    const rowIndex = Math.floor(index / columns);

    const x = margin + colIndex * (windowSize.width + gap);
    const y = margin + rowIndex * (windowSize.height + gap);

    return { x, y };
  }
}

// Export singleton
export const windowManager = new WindowManager();
export default windowManager;
