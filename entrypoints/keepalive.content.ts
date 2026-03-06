/**
 * Keepalive - Main World Content Script
 * This script runs in the page's main world, not the isolated content script world.
 * It only applies reversible keepalive patches for platforms that opt in.
 *
 * WXT configuration: world: 'MAIN'
 */

import { SUPPORTED_PLATFORM_PATTERNS } from '@/lib/platforms';
import { getStreamerInfo } from '@/services/info-capture/factory';
import {
  getKeepaliveProfile,
  PARTY_STREAM_KEEPALIVE_EVENT,
  type KeepaliveProfile,
} from '@/services/keepalive-profile';

interface KeepaliveController {
  activeCount: number;
  disposePatch: (() => void) | null;
}

const CONTROLLER_KEY = '__partyStreamKeepaliveController';

function patchAccessor(target: object, key: string, getter: () => unknown): () => void {
  const hadOwn = Object.prototype.hasOwnProperty.call(target, key);
  const originalDescriptor = Object.getOwnPropertyDescriptor(target, key);

  Object.defineProperty(target, key, {
    configurable: true,
    get: getter,
  });

  return () => {
    if (hadOwn && originalDescriptor) {
      Object.defineProperty(target, key, originalDescriptor);
      return;
    }

    delete (target as Record<string, unknown>)[key];
  };
}

function createKeepalivePatch(profile: KeepaliveProfile): () => void {
  const disposers: Array<() => void> = [];

  if (profile.patchVisibility) {
    try {
      disposers.push(patchAccessor(document, 'hidden', () => false));
    } catch {
      // ignore
    }

    try {
      disposers.push(patchAccessor(document, 'visibilityState', () => 'visible'));
    } catch {
      // ignore
    }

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

      disposers.push(() => {
        document.addEventListener = originalDocAddEventListener as Document['addEventListener'];
      });
    } catch {
      // ignore
    }

    try {
      let blockedHandler: ((this: Document, ev: Event) => unknown) | null = null;
      const hadOwn = Object.prototype.hasOwnProperty.call(document, 'onvisibilitychange');
      const originalDescriptor = Object.getOwnPropertyDescriptor(document, 'onvisibilitychange');
      Object.defineProperty(document, 'onvisibilitychange', {
        configurable: true,
        get: function () {
          return blockedHandler;
        },
        set: function (handler: ((this: Document, ev: Event) => unknown) | null) {
          blockedHandler = handler;
        },
      });
      disposers.push(() => {
        if (hadOwn && originalDescriptor) {
          Object.defineProperty(document, 'onvisibilitychange', originalDescriptor);
          return;
        }

        Reflect.deleteProperty(
          document as unknown as Record<string, unknown>,
          'onvisibilitychange'
        );
      });
    } catch {
      // ignore
    }
  }

  if (profile.patchFocusSignals) {
    try {
      const originalHasFocus = document.hasFocus.bind(document);
      document.hasFocus = function () {
        return true;
      };
      disposers.push(() => {
        document.hasFocus = originalHasFocus;
      });
    } catch {
      // ignore
    }

    const stopImmediate = (event: Event) => {
      event.stopImmediatePropagation();
    };

    window.addEventListener('blur', stopImmediate, true);
    window.addEventListener('focus', stopImmediate, true);
    disposers.push(() => {
      window.removeEventListener('blur', stopImmediate, true);
      window.removeEventListener('focus', stopImmediate, true);
    });
  }

  return () => {
    while (disposers.length > 0) {
      const dispose = disposers.pop();
      dispose?.();
    }
  };
}

export default defineContentScript({
  matches: [...SUPPORTED_PLATFORM_PATTERNS],
  world: 'MAIN',
  runAt: 'document_start',

  main() {
    const windowWithController = window as Window & {
      [CONTROLLER_KEY]?: KeepaliveController;
    };

    if (windowWithController[CONTROLLER_KEY]) {
      return;
    }

    const profile = getKeepaliveProfile(getStreamerInfo(window.location.href).platform);
    if (!profile.enabled) {
      windowWithController[CONTROLLER_KEY] = {
        activeCount: 0,
        disposePatch: null,
      };
      return;
    }

    const controller: KeepaliveController = {
      activeCount: 0,
      disposePatch: null,
    };
    windowWithController[CONTROLLER_KEY] = controller;

    const ensurePatched = () => {
      if (!controller.disposePatch) {
        controller.disposePatch = createKeepalivePatch(profile);
      }
    };

    const disablePatchedState = () => {
      if (controller.disposePatch) {
        controller.disposePatch();
        controller.disposePatch = null;
      }
    };

    window.addEventListener(PARTY_STREAM_KEEPALIVE_EVENT, (event: Event) => {
      const detail = (event as CustomEvent<{ active?: boolean }>).detail;
      if (detail?.active) {
        controller.activeCount += 1;
        ensurePatched();
        return;
      }

      controller.activeCount = Math.max(0, controller.activeCount - 1);
      if (controller.activeCount === 0) {
        disablePatchedState();
      }
    });

    window.addEventListener('pagehide', () => {
      controller.activeCount = 0;
      disablePatchedState();
    });
  },
});
