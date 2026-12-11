// The browser side of the Downloads fallback (spec §7), for the service worker:
// optional permissions, the one-time warning flag, the offscreen document that
// mints blob URLs, and chrome.downloads.

import type { DownloadEnd, DownloadsPort } from './writer';

/** The fallback route's optional permissions (manifest `optional_permissions`). */
export const FALLBACK_PERMISSIONS = { permissions: ['downloads', 'offscreen'] } as const;
/** storage.local: the user confirmed "Ask where to save" is off. */
export const WARNING_CONFIRMED_KEY = 'fallbackWarningConfirmed';
/** storage.local: parent folder inside Downloads (default "Coretax"). */
export const DOWNLOADS_PARENT_KEY = 'downloadsParent';
export const DEFAULT_DOWNLOADS_PARENT = 'Coretax';
/** storage.session: the last download a Batch saved, for "Buka folder". */
export const LAST_DOWNLOAD_KEY = 'lastDownloadId';
/** A single PDF should not take this long; past it the Document fails. */
export const DOWNLOAD_LIMIT_MS = 60_000;

/** Messages to the offscreen document carry `target: 'offscreen'`; the worker ignores them. */
export type OffscreenMessage =
  | { target: 'offscreen'; type: 'mint'; base64: string }
  | { target: 'offscreen'; type: 'revoke'; url: string };

/** The part of `chrome.downloads` the wait needs. */
export interface DownloadsApi {
  search(query: { id: number }): Promise<{ id: number; state?: string; filename?: string; error?: string }[]>;
  onChanged: {
    addListener(listener: (delta: { id: number; state?: { current?: string }; error?: { current?: string } }) => void): void;
    removeListener(listener: (delta: { id: number; state?: { current?: string }; error?: { current?: string } }) => void): void;
  };
}

/** Waits for download `id` to complete or be interrupted, or gives up after `limitMs`. */
export function waitForDownload(api: DownloadsApi, id: number, limitMs: number): Promise<DownloadEnd> {
  return new Promise((resolve) => {
    let finished = false;
    const finish = (end: DownloadEnd) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      api.onChanged.removeListener(onChanged);
      resolve(end);
    };
    const fromItem = (item: { state?: string; filename?: string; error?: string } | undefined): DownloadEnd | null => {
      if (item?.state === 'complete') return item.filename ? { state: 'complete', filename: item.filename } : { state: 'complete' };
      if (item?.state === 'interrupted') return item.error ? { state: 'interrupted', error: item.error } : { state: 'interrupted' };
      return null;
    };
    const onChanged: Parameters<DownloadsApi['onChanged']['addListener']>[0] = (delta) => {
      if (delta.id !== id) return;
      const state = delta.state?.current;
      if (state === 'interrupted') finish(delta.error?.current ? { state, error: delta.error.current } : { state });
      // The delta lacks the path: read it from the item.
      else if (state === 'complete') void api.search({ id }).then(([item]) => finish(fromItem(item) ?? { state: 'complete' }));
    };
    const timer = setTimeout(() => finish({ state: 'timeout' }), limitMs);
    api.onChanged.addListener(onChanged);
    // It may have finished before the listener was added.
    void api.search({ id }).then(([item]) => {
      const end = fromItem(item);
      if (end) finish(end);
    });
  });
}

/** The real port: chrome.* in the service worker. */
export function createChromeDownloadsPort(): DownloadsPort {
  return {
    hasPermission: () => browser.permissions.contains({ permissions: [...FALLBACK_PERMISSIONS.permissions] }),
    async warningConfirmed() {
      return (await browser.storage.local.get(WARNING_CONFIRMED_KEY))[WARNING_CONFIRMED_KEY] === true;
    },
    async parentFolder() {
      const value = (await browser.storage.local.get(DOWNLOADS_PARENT_KEY))[DOWNLOADS_PARENT_KEY];
      return typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_DOWNLOADS_PARENT;
    },
    async mintUrl(base64) {
      await ensureOffscreen();
      return (await browser.runtime.sendMessage({ target: 'offscreen', type: 'mint', base64 } satisfies OffscreenMessage)) as string;
    },
    async revokeUrl(url) {
      await browser.runtime.sendMessage({ target: 'offscreen', type: 'revoke', url } satisfies OffscreenMessage);
    },
    download: (options) => browser.downloads.download(options),
    waitDone: (id) => waitForDownload(browser.downloads as unknown as DownloadsApi, id, DOWNLOAD_LIMIT_MS),
    async rememberLast(id) {
      await browser.storage.session.set({ [LAST_DOWNLOAD_KEY]: id });
    },
  };
}

/** Marks the warning as confirmed ("Sudah dimatikan, mulai"). */
export async function confirmFallbackWarning(): Promise<void> {
  await browser.storage.local.set({ [WARNING_CONFIRMED_KEY]: true });
}

/** Opens the folder of the last download a Batch saved (fallback route only). */
export async function showLastDownload(): Promise<void> {
  const id = (await browser.storage.session.get(LAST_DOWNLOAD_KEY))[LAST_DOWNLOAD_KEY];
  if (typeof id === 'number') browser.downloads.show(id);
}

let creating: Promise<void> | null = null;

/** One offscreen document at a time (spec §7). */
async function ensureOffscreen(): Promise<void> {
  const existing = await browser.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT' as Browser.runtime.ContextType] });
  if (existing.length) return;
  creating ??= browser.offscreen
    .createDocument({
      url: browser.runtime.getURL('/offscreen.html'),
      reasons: ['BLOBS' as Browser.offscreen.Reason],
      justification: 'Membuat blob URL untuk PDF sebelum disimpan lewat Downloads',
    })
    .finally(() => (creating = null));
  await creating;
}
