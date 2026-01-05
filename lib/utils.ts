import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Platform Icons
import iconBilibili from '@/assets/icons/bilibili.png';
import iconDouyu from '@/assets/icons/douyu.png';
import iconHuya from '@/assets/icons/huya.png';
import iconDouyin from '@/assets/icons/douyin.png';
import iconTwitch from '@/assets/icons/twitch.png';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Get platform icon URL by platform identifier
 */
export function getPlatformIcon(platform?: string): string | undefined {
  if (!platform) return undefined;
  switch (platform.toLowerCase()) {
    case 'bilibili':
      return iconBilibili;
    case 'douyu':
      return iconDouyu;
    case 'huya':
      return iconHuya;
    case 'douyin':
    case 'tiktok':
      return iconDouyin;
    case 'twitch':
      return iconTwitch;
    default:
      return undefined;
  }
}
