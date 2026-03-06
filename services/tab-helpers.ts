export async function findTabByUrl(url: string): Promise<number | null> {
  const tabs = await browser.tabs.query({});
  const target = new URL(url);

  for (const tab of tabs) {
    if (!tab.url || !tab.id) continue;
    try {
      const current = new URL(tab.url);
      if (current.hostname === target.hostname && current.pathname === target.pathname) {
        return tab.id;
      }
    } catch {
      // Ignore invalid URLs.
    }
  }

  return null;
}

export function waitForTabComplete(tabId: number, timeoutMs = 15000): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      browser.tabs.onUpdated.removeListener(listener);
      resolve(false);
    }, timeoutMs);

    const listener = (id: number, changeInfo: { status?: string }) => {
      if (id === tabId && changeInfo.status === 'complete') {
        clearTimeout(timer);
        browser.tabs.onUpdated.removeListener(listener);
        resolve(true);
      }
    };

    browser.tabs.onUpdated.addListener(listener);

    browser.tabs
      .get(tabId)
      .then((tab) => {
        if (tab.status === 'complete') {
          clearTimeout(timer);
          browser.tabs.onUpdated.removeListener(listener);
          resolve(true);
        }
      })
      .catch(() => {});
  });
}

export async function waitForTabMessageReady(
  tabId: number,
  message: { type: string },
  timeoutMs = 10000,
  retryDelayMs = 250
): Promise<boolean> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      await browser.tabs.sendMessage(tabId, message);
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }

  return false;
}
