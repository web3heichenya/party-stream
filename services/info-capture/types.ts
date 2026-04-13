import type { StreamerInfo } from '@/types';

export interface InfoCaptureStrategy {
  platformId: StreamerInfo['platform'];
  hostPatterns: RegExp[];
  extract(url: string): StreamerInfo | null;
}
