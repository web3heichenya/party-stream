import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Platform Icons
import iconBilibili from '@/assets/icons/bilibili.png';
import iconDouyu from '@/assets/icons/douyu.png';
import iconHuya from '@/assets/icons/huya.png';
import iconDouyin from '@/assets/icons/douyin.png';
import iconTwitch from '@/assets/icons/twitch.png';
import iconYoutube from '@/assets/icons/youtube.png';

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
    case 'youtube':
      return iconYoutube;
    default:
      return undefined;
  }
}

/**
 * Recursively search for elements in Shadow DOM
 */
export function querySelectorAllDeep(
  selector: string,
  root: Document | ShadowRoot | HTMLElement = document
): Element[] {
  const elements: Element[] = [];

  // 1. Search in current root
  elements.push(...Array.from(root.querySelectorAll(selector)));

  // 2. Traverse all child elements to find shadowRoot
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let node: Node | null = walker.currentNode;

  while (node) {
    const el = node as HTMLElement;
    if (el.shadowRoot) {
      elements.push(...querySelectorAllDeep(selector, el.shadowRoot));
    }
    node = walker.nextNode();
  }

  return elements;
}
