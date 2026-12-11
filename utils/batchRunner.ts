// Drives one Batch (spec §4–§7). Runs in the content script, but takes every
// side effect as a dependency so it can be tested and extended:
//   - ticket 21 adds a page walker for scope "all" (see `pagesFor`),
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

  if (run.scope !== 'page') {
    return emit({ type: 'stopped', reason: 'Cakupan "Semua hasil filter" belum tersedia; pilih "Halaman ini saja".' });
  }

  const subfolder = batchSubfolder({ title: deps.pageTitle(), at: deps.now(), format: deps.subfolderFormat });
  const savedFileNames = new Set<string>();
  await deps.catcher.arm();
  try {
    await deps.settle(run.table);
    const total = dataRows(run.table).length;
    emit({ type: 'started', scope: run.scope, total, page: currentPage(run.table), folder, subfolder });

    for (let row = 0; row < total; row++) {
      if (run.signal.aborted) return emit({ type: 'stopped', reason: STOPPED_BY_USER });
      await fetchRow(row, { run, deps, emit, subfolder, savedFileNames });
      emit({ type: 'row-done', row: row + 1 });
    }
    emit({ type: 'finished' });
  } catch (error) {
    emit({ type: 'stopped', reason: error instanceof Error ? error.message : String(error) });
  } finally {
    await deps.catcher.disarm();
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

/** The paginator's highlighted page number, or 1 when the list has no paginator. */
function currentPage(table: HTMLTableElement): number {
  const container = table.closest('.p-datatable') ?? table.parentElement;
  const text = container?.querySelector('.p-paginator-page.p-highlight')?.textContent ?? '';
  const page = Number.parseInt(text, 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}
