/**
 * Centralized Type Definitions
 */

// ============ Window & Region Types ============
export interface CaptureRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PipWindow {
  id: string;
  sourceTabId: number;
  targetTabId: number;
  streamerInfo: StreamerInfo;
  region: CaptureRegion;
  position: { x: number; y: number };
  size: { width: number; height: number };
  isMuted: boolean;
  isVisible: boolean;
  createdAt: number;
}

export interface LayoutTemplate {
  id: string;
  name: string;
  icon: string;
  positions: Array<{
    x: string; // CSS percentage value, e.g. '70%'
    y: string;
    width: string;
    height: string;
  }>;
}

// ============ Streamer Types ============
export interface StreamerInfo {
  platform: 'bilibili' | 'douyu' | 'huya' | 'unknown';
  platformLabel: string;
  roomId: string;
  streamerName: string;
  roomUrl: string;
  avatar?: string;
  category?: string;
}

// ============ Video Capture Types ============
export interface VideoCaptureStrategy {
  platformId: string;
  findVideoElement(): HTMLVideoElement | HTMLCanvasElement | null;
}

// ============ Region Selector Types ============
export interface RegionSelectorResult {
  region: CaptureRegion;
  streamerInfo: StreamerInfo;
}
