// Spec §5 "stop if the list changes under the Batch": watches the list
// responses the catcher forwards, the page address and the paginator while a
// Batch runs, and throws a `BatchStop` when the list is no longer the one the
// Batch walks.

import type { ListGuard } from './batchState';
import { BatchStop, LEFT_LIST, LIST_CHANGED } from './batchStop';
import { currentPage } from './documentList';

/** One list response: its `TotalRecords` and the request's filter, sort and paging. */
export interface ListSeen {
  /** Path of the list request: tells apart several Document Lists on one page. */
  source: string;
  totalRecords: number;
  /** Filter, sort and page size of the request (spec §5); null when unreadable. */
  query: string | null;
  /** Index of the first row requested; null when unreadable. */
  first: number | null;
}

/** What the watch reads from the page. */
export interface WatchedPage {
  /** The tab's address (origin and path). */
  address(): string;
  /** List responses seen since the last call, oldest first. */
  takeLists(): ListSeen[];
}

/**
 * Every list response must keep the filter and sort the Batch started with, and
 * the page it is on, except across the Batch's own page moves. The page address
 * must not change and the table must stay in the page: either means the tab
 * left the Document List.
 */
export class ListWatch {
  /** Filter/sort and first row of each list source, as the Batch knows them. */
  private readonly sources = new Map<string, { query: string | null; first: number | null; total: number }>();
  /** The source that answered the Batch's own page moves: this Batch's list. */
  private ownSource: string | null = null;
  private page: number | null = null;
  private readonly address: string;
  /** True while the Batch's own page move is settling: a new First is expected. */
  moving = false;

  /** `guard` restores the list an earlier Batch walked; its First is learned again. */
  constructor(
    private readonly watched: WatchedPage,
    private readonly table: HTMLTableElement,
    guard: ListGuard | null = null,
  ) {
    this.address = guard?.address ?? watched.address();
    if (guard) {
      this.ownSource = guard.ownSource;
      for (const s of guard.sources) this.sources.set(s.source, { query: s.query, first: null, total: s.total });
    }
  }

  guard(): ListGuard {
    return {
      address: this.address,
      ownSource: this.ownSource,
      sources: [...this.sources].map(([source, { query, total }]) => ({ source, query, total })),
    };
  }

  /**
   * `TotalRecords` of this Batch's list: the source of its own page moves, or the
   * only source seen; null while it is ambiguous or unknown.
   */
  get totalRecords(): number | null {
    if (this.ownSource) return this.sources.get(this.ownSource)?.total ?? null;
    return this.sources.size === 1 ? [...this.sources.values()][0]!.total : null;
  }

  expectPage(page: number) {
    this.page = page;
  }

  /** Throws when the list or the address changed; `moving` accepts a new page. */
  check() {
    const moving = this.moving;
    if (this.watched.address() !== this.address || !this.table.isConnected) throw new BatchStop('session', LEFT_LIST);
    for (const list of this.watched.takeLists()) {
      const known = this.sources.get(list.source);
      if (moving) this.ownSource = list.source;
      if (!known) {
        this.sources.set(list.source, { query: list.query, first: list.first, total: list.totalRecords });
        continue;
      }
      known.total = list.totalRecords;
      if (list.query !== null) {
        if (known.query === null) known.query = list.query;
        else if (list.query !== known.query) throw new BatchStop('list-changed', LIST_CHANGED);
      }
      if (list.first !== null) {
        if (known.first === null || moving) known.first = list.first;
        else if (list.first !== known.first) throw new BatchStop('list-changed', LIST_CHANGED);
      }
    }
    if (!moving && this.page !== null && currentPage(this.table) !== this.page) throw new BatchStop('list-changed', LIST_CHANGED);
  }
}
