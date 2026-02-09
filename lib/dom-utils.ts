// Minimal DOM helpers used by the PiP overlay.

export function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function getElement<T extends Element = HTMLElement>(
  root: ParentNode,
  selector: string
): T | null {
  return root.querySelector(selector) as T | null;
}

export function getVideoElement(root: ParentNode): HTMLVideoElement | null {
  return root.querySelector('video');
}

export function getInputElement(root: ParentNode, selector: string): HTMLInputElement | null {
  return getElement<HTMLInputElement>(root, selector);
}

export function getButtonElement(root: ParentNode, selector: string): HTMLButtonElement | null {
  return getElement<HTMLButtonElement>(root, selector);
}
