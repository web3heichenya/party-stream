/**
 * Centralized Type Definitions
 */
import type { PlatformId } from '@/lib/platforms';

// ============ Window & Region Types ============
export interface CaptureRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PipWindow {
  id: string;
  captureId: string;
  sourceTabId: number;
  targetTabId: number;
  sourceTabMutedBeforeDeploy?: boolean;
  sourceElementId?: string;
  sourceAspectRatio?: number;
  streamerInfo: StreamerInfo;
  region: CaptureRegion;
  position: { x: number; y: number };
  size: { width: number; height: number };
  volume: number; // 0-100 integer range, 0 means muted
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
  platform: PlatformId;
  platformLabel: string;
  roomId: string;
  streamerName: string;
  roomUrl: string;
  avatar?: string;
  category?: string;
}

export interface GenericMediaInfo {
  platformLabel: string;
  streamerName: string;
  roomUrl: string;
}

export interface VideoQuickActionTarget {
  id: string;
  aspectRatio: number;
  rect: { top: number; left: number; width: number; height: number };
  mediaInfo: GenericMediaInfo;
}

// ============ Video Capture Types ============
export interface VideoCaptureStrategy {
  platformId: PlatformId;
  findVideoElement(): HTMLVideoElement | HTMLCanvasElement | null;
}

// ============ Region Selector Types ============
export interface RegionSelectorResult {
  region: CaptureRegion;
  streamerInfo: StreamerInfo;
}
