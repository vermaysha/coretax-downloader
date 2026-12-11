// Asks the content script of the active tab which Document Lists it found.
import type { GetListsMessage, ListsReport } from '@/utils/messages';

/** The tab to report on: the active tab, or `?tab=<id>` in the e2e build. */
async function targetTabId(): Promise<number | undefined> {
  if (import.meta.env.MODE === 'e2e') {
    const param = new URLSearchParams(location.search).get('tab');
    if (param) return Number(param);
  }
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

/** The report, or null when the tab is not a Coretax page (no content script answers). */
export async function detectLists(): Promise<ListsReport | null> {
  const tabId = await targetTabId();
  if (tabId === undefined) return null;
  try {
    const report = await browser.tabs.sendMessage(tabId, { type: 'ctd:get-lists' } satisfies GetListsMessage);
    return (report as ListsReport | undefined) ?? null;
  } catch {
    return null;
  }
}
