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
