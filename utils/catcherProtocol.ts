// window.postMessage protocol between the catcher (main world) and the content
// script (isolated world), spec §2. Both sides check `event.source === window`
// and the tag.

import type { DocumentResponse } from './envelope';

export const CATCHER_TAG = 'ctd-catcher';

/** Content script → catcher. */
export type ToCatcher = { tag: typeof CATCHER_TAG; from: 'ext'; kind: 'arm'; on: boolean; id: number };

/** Catcher → content script. */
export type FromCatcher =
  | { tag: typeof CATCHER_TAG; from: 'page'; kind: 'armed'; on: boolean; id: number }
  | { tag: typeof CATCHER_TAG; from: 'page'; kind: 'document'; response: DocumentResponse }
  | { tag: typeof CATCHER_TAG; from: 'page'; kind: 'list'; totalRecords: number };

export function isFromCatcher(data: unknown): data is FromCatcher {
  const d = data as { tag?: unknown; from?: unknown } | null;
  return !!d && d.tag === CATCHER_TAG && d.from === 'page';
}

export function isToCatcher(data: unknown): data is ToCatcher {
  const d = data as { tag?: unknown; from?: unknown; kind?: unknown } | null;
  return !!d && d.tag === CATCHER_TAG && d.from === 'ext' && d.kind === 'arm';
}
