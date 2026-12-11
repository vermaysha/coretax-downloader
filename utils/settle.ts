// Spec §6 settle rule: no loading overlay and no table mutations for ~700 ms.

export const QUIET_MS = 700;
/** Spec §6 page limit: a list that does not settle within 60 s stops the Batch. */
export const PAGE_LIMIT_MS = 60_000;
const POLL_MS = 100;

import { PAGE_TIMEOUT } from './batchStop';
import { listContainer } from './documentList';

const OVERLAY = '.p-datatable-loading-overlay, .p-datatable-loading-icon';

/** Resolves once the list around `table` has settled; rejects after the page limit. */
export async function settle(table: HTMLTableElement, limitMs = PAGE_LIMIT_MS): Promise<void> {
  const container = listContainer(table);
  const start = Date.now();
  let lastChange = Date.now();
  const observer = new MutationObserver(() => (lastChange = Date.now()));
  observer.observe(container, { childList: true, subtree: true });
  try {
    while (container.querySelector(OVERLAY) || Date.now() - lastChange < QUIET_MS) {
      if (Date.now() - start > limitMs) throw new Error(PAGE_TIMEOUT);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  } finally {
    observer.disconnect();
  }
}
