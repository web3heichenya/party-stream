/**
 * Scene Types for Save and Share Feature
 */
import type { PlatformId } from '@/lib/platforms';

/**
 * Normalized region coordinates (0-1 range)
 */
export interface NormalizedRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Stream information within a scene
 */
export interface SceneStream {
  platform: PlatformId;
  roomId: string;
  roomUrl: string;
  streamerName: string;
  avatar?: string;
  region: NormalizedRegion;
  regionAspectRatio: number;
  position: { x: string; y: string };
  size: { width: string; height: string };
  volume: number;
}

/**
 * Scene configuration
 */
export interface Scene {
  version: 1;
  id: string;
  name: string;
  createdAt: number;
  targetStream: SceneStream;
  sourceStreams: SceneStream[];
}
