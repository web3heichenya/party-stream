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

    console.log('[Party Stream] Keepalive activated (main world)');

    // Override document.hidden
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: function () {
        return false;
      },
    });

    // Override document.visibilityState
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: function () {
        return 'visible';
      },
    });

    // Override document.hasFocus()
    document.hasFocus = function () {
      return true;
    };

    // Block visibilitychange event listeners from being registered
    const originalAddEventListener = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions
    ) {
      if (type === 'visibilitychange') {
        console.log('[Party Stream] Blocked visibilitychange listener registration');
        return;
      }
      return originalAddEventListener.call(this, type, listener, options);
    };

    // Block onvisibilitychange property setter
    let blockedHandler: ((this: Document, ev: Event) => unknown) | null = null;
    Object.defineProperty(document, 'onvisibilitychange', {
      configurable: true,
      get: function () {
        return blockedHandler;
      },
      set: function (handler: ((this: Document, ev: Event) => unknown) | null) {
        console.log('[Party Stream] Blocked onvisibilitychange handler');
        blockedHandler = handler;
        // Don't actually set it
      },
    });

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
