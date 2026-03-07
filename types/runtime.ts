import type { CaptureRegion, PipWindow, StreamerInfo } from '@/types';

export const RUNTIME_STATE_VERSION = 1 as const;

export interface PendingCapture {
  id: string;
  sourceTabId: number;
  sourceElementId?: string;
  sourceAspectRatio?: number;
  region: CaptureRegion;
  streamerInfo: StreamerInfo;
  createdAt: number;
  volume?: number;
  tabMuted?: boolean;
}

export interface RuntimeStateSnapshot {
  version: typeof RUNTIME_STATE_VERSION;
  updatedAt: number;
  pendingCaptures: PendingCapture[];
  windows: PipWindow[];
}
