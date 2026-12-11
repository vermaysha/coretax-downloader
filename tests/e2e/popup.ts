// Opens the popup as a page for the Coretax tab. A popup opened as a page is
// its own tab, so the e2e build reads the tab to report on from `?tab=<id>`.
import type { BrowserContext, Worker } from '@playwright/test';

export async function openPopupFor(context: BrowserContext, sw: Worker, extensionId: string) {
  // Runs in the service worker, where `chrome` exists; this file is not typed for it.
  const tabId = await sw.evaluate(async () => {
    const { chrome } = globalThis as unknown as {
      chrome: { tabs: { query(q: { url: string }): Promise<{ id?: number }[]> } };
    };
    return (await chrome.tabs.query({ url: 'https://coretaxdjp.pajak.go.id/*' }))[0]!.id!;
  });
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html?tab=${tabId}`);
  return popup;
}
