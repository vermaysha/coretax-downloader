// window.postMessage protocol between the catcher (main world) and the content
// script (isolated world), spec §2. Both sides check `event.source === window`
// and the tag.

import type { CatcherProblem, DocumentResponse } from './envelope';
import type { ListQuery } from './listQuery';

/** A list response as the catcher forwards it: `TotalRecords` plus filter, sort and paging. */
export interface ListMessage extends ListQuery {
  /** Path of the list request (no origin, no query). */
  source: string;
  totalRecords: number;
}

export const CATCHER_TAG = 'ctd-catcher';

/** Content script → catcher. */
export type ToCatcher =
  | { tag: typeof CATCHER_TAG; from: 'ext'; kind: 'arm'; on: boolean; id: number }
  /** Asks for the latest response of each list, without arming (spec §10 guard). */
  | { tag: typeof CATCHER_TAG; from: 'ext'; kind: 'peek'; id: number };

/** Catcher → content script. */
export type FromCatcher =
  /** `last`: the latest response of each list before arming, so a Batch knows its starting list. */
  | { tag: typeof CATCHER_TAG; from: 'page'; kind: 'armed'; on: boolean; id: number; last: ListMessage[] }
  /** Answer to `peek`. */
  | { tag: typeof CATCHER_TAG; from: 'page'; kind: 'lists'; id: number; last: ListMessage[] }
  | { tag: typeof CATCHER_TAG; from: 'page'; kind: 'document'; response: DocumentResponse }
  | { tag: typeof CATCHER_TAG; from: 'page'; kind: 'list'; list: ListMessage }
  /** Spec §4 point 4, §6: the Batch must stop (expired session or unrecognised shape). */
  | { tag: typeof CATCHER_TAG; from: 'page'; kind: 'problem'; problem: CatcherProblem };

export function isFromCatcher(data: unknown): data is FromCatcher {
  const d = data as { tag?: unknown; from?: unknown } | null;
  return !!d && d.tag === CATCHER_TAG && d.from === 'page';
}

export function isToCatcher(data: unknown): data is ToCatcher {
  const d = data as { tag?: unknown; from?: unknown; kind?: unknown } | null;
  return !!d && d.tag === CATCHER_TAG && d.from === 'ext' && (d.kind === 'arm' || d.kind === 'peek');
}
