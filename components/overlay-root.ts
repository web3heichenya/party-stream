import contentStyles from '@/assets/styles/content.css?inline';

const HOST_ATTR = 'data-party-stream-overlay-host';
const ROOT_SELECTOR = '.ps-overlay-root';

interface OverlayRootState {
  host: HTMLElement;
  root: HTMLDivElement;
}

let overlayState: OverlayRootState | null = null;

function getExistingHost(): HTMLElement | null {
  return document.querySelector(`[${HOST_ATTR}]`);
}

function createOverlayHost(): OverlayRootState {
  const host = document.createElement('div');
  host.setAttribute(HOST_ATTR, 'true');
  host.style.position = 'fixed';
  host.style.inset = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '2147483640';
  host.style.contain = 'layout style';

  const shadowRoot = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = `${contentStyles}\n.ps-overlay-root { position: fixed; inset: 0; pointer-events: none; z-index: 2147483640; }\n.ps-overlay-root > * { pointer-events: auto; }`;

  const root = document.createElement('div');
  root.className = 'ps-overlay-root';

  shadowRoot.append(styleEl, root);
  (document.fullscreenElement || document.documentElement).appendChild(host);

  return { host, root };
}

export function ensureOverlayRoot(): HTMLDivElement {
  if (overlayState?.host.isConnected) {
    return overlayState.root;
  }

  const existingHost = getExistingHost();
  if (existingHost?.shadowRoot) {
    const existingRoot = existingHost.shadowRoot.querySelector(ROOT_SELECTOR);
    if (existingRoot instanceof HTMLDivElement) {
      overlayState = { host: existingHost, root: existingRoot };
      return existingRoot;
    }
  }

  overlayState = createOverlayHost();
  return overlayState.root;
}

export function findOverlayRoot(): HTMLDivElement | null {
  if (overlayState?.host.isConnected) {
    return overlayState.root;
  }

  const existingHost = getExistingHost();
  if (!existingHost?.shadowRoot) return null;
  const existingRoot = existingHost.shadowRoot.querySelector(ROOT_SELECTOR);
  if (!(existingRoot instanceof HTMLDivElement)) return null;

  overlayState = { host: existingHost, root: existingRoot };
  return existingRoot;
}

export function moveOverlayHost(target: HTMLElement | null): void {
  const root = ensureOverlayRoot();
  const host =
    root.getRootNode() instanceof ShadowRoot ? (root.getRootNode() as ShadowRoot).host : null;
  if (!(host instanceof HTMLElement)) return;

  const parent = target || document.documentElement;
  if (host.parentElement !== parent) {
    parent.appendChild(host);
  }
}
