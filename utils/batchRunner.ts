// Drives one Batch (spec §4–§7). Runs in the content script, but takes every
// side effect as a dependency so it can be tested and extended:
//   - scope "all" walks every page with the paginator (ticket 21),
//   - ticket 22 adds limits, pause and expired-session stops around `fetchDocument`,
//   - ticket 23 swaps the writer behind `deps.writer` (service worker side),
//   - ticket 25 starts from a recorded (page, row) and carries counts.

import type { BatchScope } from './batch';
import type { BatchEvent } from './batchState';
import { isPdfButton } from './documentList';
import type { DocumentResponse } from './envelope';
import { batchSubfolder, type NamingFn } from './naming';
import type { DocumentWriter } from './writer';

/** Spec §6: a Document that does not answer within 30 s fails with "waktu habis". */
export const DOCUMENT_LIMIT_MS = 30_000;
/** How often the card re-checks folder access while it waits for the folder page. */
export const ACCESS_POLL_MS = 1_000;

export interface CatcherPort {
  /** Hold back the page's own save and forward Document responses. */
  arm(): Promise<void>;
  disarm(): Promise<void>;
  /** The next Document response, or null after `timeoutMs`. Call before clicking. */
  awaitDocument(timeoutMs: number): Promise<DocumentResponse | null>;
  /**
   * List responses seen since the last call, oldest first. The first call after
   * `arm` also returns the list response seen just before the Batch, if any.
   */
  takeLists(): ListSeen[];
}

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

export interface BatchDeps {
  catcher: CatcherPort;
  writer: DocumentWriter;
  naming: NamingFn;
  /** Resolves once the list has settled (spec §6). */
  settle(table: HTMLTableElement): Promise<void>;
  wait(ms: number): Promise<void>;
  openFolderPage(): void;
  /** The page heading, for the Batch subfolder. */
  pageTitle(): string;
  now(): Date;
  /** Batch subfolder format, from settings (spec §8); default `{judul halaman} {tanggal} {jam}`. */
  subfolderFormat?: string;
  /** The tab's address; a change stops the Batch (spec §5). */
  address(): string;
}

export interface BatchRun {
  table: HTMLTableElement;
  scope: BatchScope;
  /** "Hentikan": the Batch stops before the next Document. */
  signal: AbortSignal;
}

const STOPPED_BY_USER = 'Dihentikan oleh Anda. File yang sudah tersimpan tetap ada.';

/** Runs one Batch to its end, reporting every step through `emit`. Never throws. */
export async function runBatch(run: BatchRun, deps: BatchDeps, emit: (event: BatchEvent) => void): Promise<void> {
  emit({ type: 'checking', scope: run.scope });

  const folder = await waitForAccess(run, deps, emit);
  if (folder === null) return emit({ type: 'stopped', reason: STOPPED_BY_USER });

  const subfolder = batchSubfolder({ title: deps.pageTitle(), at: deps.now(), format: deps.subfolderFormat });
  const ctx: RowContext = { run, deps, emit, subfolder, savedFileNames: new Set(), watch: new ListWatch(deps), page: 1 };
  await deps.catcher.arm();
  try {
    await deps.settle(run.table);
    ctx.watch.check();
    if (run.scope === 'all') await rewind(ctx);
    ctx.page = currentPage(run.table);
    ctx.watch.expectPage(run.table, ctx.page);

    let processed = 0;
    let total = estimateTotal(ctx, processed);
    emit({ type: 'started', scope: run.scope, total, page: ctx.page, folder, subfolder });

    for (;;) {
      const rows = dataRows(run.table).length;
      for (let row = 0; row < rows; row++) {
        if (run.signal.aborted) return emit({ type: 'stopped', reason: STOPPED_BY_USER });
        await fetchRow(row, ctx);
        emit({ type: 'row-done', row: row + 1 });
        processed++;
        const next = estimateTotal(ctx, processed - row - 1);
        if (next !== total) emit({ type: 'total', total: (total = next) });
      }
      if (run.scope !== 'all' || !(await turnPage(ctx, 'next'))) break;
      if (run.signal.aborted) return emit({ type: 'stopped', reason: STOPPED_BY_USER });
      emit({ type: 'page', page: ctx.page });
      const next = estimateTotal(ctx, processed);
      if (next !== total) emit({ type: 'total', total: (total = next) });
    }

    const reported = ctx.watch.totalRecords;
    if (run.scope === 'all' && reported !== null && reported !== processed) {
      emit({ type: 'mismatch', totalRecords: reported, processed });
    }
    emit({ type: 'finished' });
  } catch (error) {
    emit({ type: 'stopped', reason: error instanceof Error ? error.message : String(error) });
  } finally {
    await deps.catcher.disarm();
  }
}

/**
 * Rows in scope: `TotalRecords` when known ("Semua hasil filter"), otherwise the
 * rows before this page plus the rows showing.
 */
function estimateTotal(ctx: RowContext, before: number): number {
  const showing = dataRows(ctx.run.table).length;
  if (ctx.run.scope === 'all' && ctx.watch.totalRecords !== null) return ctx.watch.totalRecords;
  return before + showing;
}

/** Spec §5: back to page 1 by clicking previous until it is disabled. */
async function rewind(ctx: RowContext) {
  while (await turnPage(ctx, 'prev')) {
    if (ctx.run.signal.aborted) return;
  }
}

/**
 * Clicks the paginator's previous or next button once and waits for the new page.
 * Returns false when the button is missing or disabled (first or last page).
 */
async function turnPage(ctx: RowContext, direction: 'prev' | 'next'): Promise<boolean> {
  const { run, deps, watch } = ctx;
  await deps.settle(run.table);
  watch.check();
  const button = paginatorButton(run.table, direction);
  if (!button) return false;
  const from = currentPage(run.table);
  const to = direction === 'next' ? from + 1 : from - 1;
  button.click();
  await deps.settle(run.table);
  watch.check({ moving: true });
  if (currentPage(run.table) !== to) throw new Error(LIST_CHANGED);
  ctx.page = to;
  watch.expectPage(run.table, to);
  return true;
}

const LIST_CHANGED = 'Daftar berubah selama Batch (filter, urutan atau halaman diubah). File yang sudah tersimpan tetap ada.';
const ADDRESS_CHANGED = 'Alamat halaman berubah selama Batch. File yang sudah tersimpan tetap ada.';

/**
 * Spec §5 "stop if the list changes under the Batch": every list response must
 * keep the filter and sort the Batch started with, and the page it is on, except
 * across the Batch's own page moves. The page address must not change either.
 */
class ListWatch {
  /** Filter/sort and first row of each list source, as the Batch knows them. */
  private readonly sources = new Map<string, { query: string | null; first: number | null; total: number }>();
  /** The source that answered the Batch's own page moves: this Batch's list. */
  private own: string | null = null;
  private page: { table: HTMLTableElement; page: number } | null = null;
  private readonly address: string;

  constructor(private readonly deps: BatchDeps) {
    this.address = deps.address();
  }

  /**
   * `TotalRecords` of this Batch's list: the source of its own page moves, or the
   * only source seen; null while it is ambiguous or unknown.
   */
  get totalRecords(): number | null {
    if (this.own) return this.sources.get(this.own)?.total ?? null;
    return this.sources.size === 1 ? [...this.sources.values()][0]!.total : null;
  }

  expectPage(table: HTMLTableElement, page: number) {
    this.page = { table, page };
  }

  /** Throws when the list or the address changed; `moving` accepts a new page. */
  check({ moving = false } = {}) {
    if (this.deps.address() !== this.address) throw new Error(ADDRESS_CHANGED);
    for (const list of this.deps.catcher.takeLists()) {
      const known = this.sources.get(list.source);
      if (moving) this.own = list.source;
      if (!known) {
        this.sources.set(list.source, { query: list.query, first: list.first, total: list.totalRecords });
        continue;
      }
      known.total = list.totalRecords;
      if (list.query !== null) {
        if (known.query === null) known.query = list.query;
        else if (list.query !== known.query) throw new Error(LIST_CHANGED);
      }
      if (list.first !== null) {
        if (known.first === null || moving) known.first = list.first;
        else if (list.first !== known.first) throw new Error(LIST_CHANGED);
      }
    }
    if (!moving && this.page && currentPage(this.page.table) !== this.page.page) throw new Error(LIST_CHANGED);
  }
}

/** The folder name once access is granted; null when stopped while waiting. */
async function waitForAccess(run: BatchRun, deps: BatchDeps, emit: (event: BatchEvent) => void): Promise<string | null> {
  let access = await deps.writer.access();
  if (access.state === 'granted') return access.folder;

  emit({ type: 'access-needed', access });
  // The Downloads warning is answered in the card itself; everything else in the folder page.
  if (access.state !== 'downloads-warning') deps.openFolderPage();
  while (access.state !== 'granted') {
    await deps.wait(ACCESS_POLL_MS);
    if (run.signal.aborted) return null;
    const next = await deps.writer.access();
    if (next.state !== 'granted' && next.state !== access.state) emit({ type: 'access-needed', access: next });
    access = next;
  }
  return access.folder;
}

interface RowContext {
  run: BatchRun;
  deps: BatchDeps;
  emit: (event: BatchEvent) => void;
  subfolder: string;
  savedFileNames: Set<string>;
  watch: ListWatch;
  /** 1-based page the Batch is on. */
  page: number;
}

/** Fetches every Document of one row, top to bottom; the row is found again by index each time. */
async function fetchRow(rowIndex: number, ctx: RowContext) {
  const row = rowIndex + 1;
  const buttons = rowPdfButtons(dataRows(ctx.run.table)[rowIndex]);
  if (!buttons.some((b) => !b.disabled)) return ctx.emit({ type: 'no-document', row });

  for (let index = 0; index < buttons.length; index++) {
    if (buttons[index]!.disabled) continue;
    if (ctx.run.signal.aborted) return;
    await fetchDocument(rowIndex, index, ctx);
  }
}

async function fetchDocument(rowIndex: number, buttonIndex: number, ctx: RowContext) {
  const { deps, emit } = ctx;
  const row = rowIndex + 1;
  const document = buttonIndex + 1;

  await deps.settle(ctx.run.table);
  ctx.watch.check();
  // e-Faktur re-renders rows after each download: take the button again and re-check §3.
  const rowElement = dataRows(ctx.run.table)[rowIndex];
  const button = rowPdfButtons(rowElement)[buttonIndex];
  if (!rowElement || !button || button.disabled || !isPdfButton(button)) {
    return emit({ type: 'failed', row, document, reason: 'Tombol PDF tidak ditemukan lagi' });
  }

  emit({ type: 'document', row, document });
  const pending = deps.catcher.awaitDocument(DOCUMENT_LIMIT_MS);
  button.click();
  const response = await pending;

  if (!response) return emit({ type: 'failed', row, document, reason: 'waktu habis' });
  if (!response.ok || !response.content) {
    return emit({ type: 'failed', row, document, reason: response.message || 'Coretax tidak mengirim dokumen' });
  }
  if (response.fileName && ctx.savedFileNames.has(response.fileName)) {
    return emit({ type: 'duplicate', row, document, name: response.fileName });
  }

  const { name, fallback } = deps.naming({ fileName: response.fileName, row: rowElement });
  const result = await deps.writer.write({ subfolder: ctx.subfolder, name, base64: response.content });
  if (!result.ok) return emit({ type: 'failed', row, document, reason: `Gagal menyimpan: ${result.error}` });
  if (response.fileName) ctx.savedFileNames.add(response.fileName);
  if (fallback) emit({ type: 'name-fallback', row, document, reason: fallback });
  emit({ type: 'saved', row, document, name: result.name });
}

/** Body rows that hold data (not PrimeNG's "Tidak ada data" row). */
export function dataRows(table: HTMLTableElement): HTMLTableRowElement[] {
  return [...table.querySelectorAll<HTMLTableRowElement>('tbody > tr')].filter(
    (r) => r.closest('table') === table && !r.classList.contains('p-datatable-emptymessage'),
  );
}

function rowPdfButtons(row: HTMLTableRowElement | undefined): HTMLButtonElement[] {
  if (!row) return [];
  return [...row.querySelectorAll('button')].filter((b) => b.closest('tr') === row && isPdfButton(b));
}

function paginatorButton(table: HTMLTableElement, direction: 'prev' | 'next'): HTMLButtonElement | null {
  const container = table.closest('.p-datatable') ?? table.parentElement;
  const button = container?.querySelector<HTMLButtonElement>(`.p-paginator-${direction}`);
  if (!button || button.disabled || button.classList.contains('p-disabled')) return null;
  return button;
}

/** The paginator's highlighted page number, or 1 when the list has no paginator. */
function currentPage(table: HTMLTableElement): number {
  const container = table.closest('.p-datatable') ?? table.parentElement;
  const text = container?.querySelector('.p-paginator-page.p-highlight')?.textContent ?? '';
  const page = Number.parseInt(text, 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}
