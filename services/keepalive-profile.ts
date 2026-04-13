import type { PlatformId } from '@/lib/platforms';

export const PARTY_STREAM_KEEPALIVE_EVENT = 'party-stream:keepalive';

export interface KeepaliveProfile {
  enabled: boolean;
  patchVisibility: boolean;
  patchFocusSignals: boolean;
}

const ENABLED_PROFILE: KeepaliveProfile = {
  enabled: true,
  patchVisibility: true,
  patchFocusSignals: true,
};

const DISABLED_PROFILE: KeepaliveProfile = {
  enabled: false,
  patchVisibility: false,
  patchFocusSignals: false,
};

const KEEPALIVE_PROFILES: Record<PlatformId, KeepaliveProfile> = {
  bilibili: ENABLED_PROFILE,
  douyu: ENABLED_PROFILE,
  huya: ENABLED_PROFILE,
  douyin: ENABLED_PROFILE,
  tiktok: ENABLED_PROFILE,
  twitch: DISABLED_PROFILE,
  youtube: DISABLED_PROFILE,
  unknown: DISABLED_PROFILE,
};

export function getKeepaliveProfile(platform: PlatformId): KeepaliveProfile {
  return KEEPALIVE_PROFILES[platform] || DISABLED_PROFILE;
}
