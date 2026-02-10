/**
 * Keepalive - Main World Content Script
 * This script runs in the page's main world, not the isolated content script world.
 * It tricks streaming sites into thinking the tab is always visible.
 *
 * WXT configuration: world: 'MAIN'
 */

import { SUPPORTED_PLATFORM_PATTERNS } from '@/lib/platforms';

export default defineContentScript({
  matches: [...SUPPORTED_PLATFORM_PATTERNS],
  world: 'MAIN',
  runAt: 'document_start',

  main() {
    // Skip if already injected
    if ((window as unknown as { __partyStreamKeepalive?: boolean }).__partyStreamKeepalive) {
      return;
    }
    (window as unknown as { __partyStreamKeepalive: boolean }).__partyStreamKeepalive = true;

    // Keep quiet by default; this runs on every supported page load.

    // Override document.hidden (best-effort: some browsers may make this non-configurable)
    try {
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: function () {
          return false;
        },
      });
    } catch {
      // ignore
    }

    // Override document.visibilityState
    try {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: function () {
          return 'visible';
        },
      });
    } catch {
      // ignore
    }

    // Override document.hasFocus()
    try {
      document.hasFocus = function () {
        return true;
      };
    } catch {
      // ignore
    }

    // Block visibilitychange listeners with minimal blast radius:
    // Patch only document.addEventListener (instead of EventTarget.prototype) to avoid breaking
    // other components that rely on addEventListener semantics.
    try {
      const originalDocAddEventListener = document.addEventListener.bind(document);
      document.addEventListener = function (
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions
      ) {
        if (type === 'visibilitychange') return;
        return originalDocAddEventListener(type, listener, options);
      } as Document['addEventListener'];
    } catch {
      // ignore
    }

    // Block onvisibilitychange property setter
    let blockedHandler: ((this: Document, ev: Event) => unknown) | null = null;
    try {
      Object.defineProperty(document, 'onvisibilitychange', {
        configurable: true,
        get: function () {
          return blockedHandler;
        },
        set: function (handler: ((this: Document, ev: Event) => unknown) | null) {
          blockedHandler = handler;
          // Don't actually set it
        },
      });
    } catch {
      // ignore
    }

    // For sites that check window blur/focus
    window.addEventListener(
      'blur',
      function (e) {
        e.stopImmediatePropagation();
      },
      true
    );

    window.addEventListener(
      'focus',
      function (e) {
        e.stopImmediatePropagation();
      },
      true
    );
  },
});
