// Drives one Batch (spec §4–§7). Runs in the content script, but takes every
// side effect as a dependency so it can be tested: the catcher, the writer (the
// service worker side, folder or Downloads route), naming, settling and time.
// Scope "all" walks every page with the paginator; limits, the pause after
// failures in a row and the stops follow spec §6; a resumed Batch starts from a
// recorded (page, row) and carries its counts (spec §10).

import type { BatchScope } from './batch';
import type { BatchEvent, BatchFailure, BatchProgress, ListGuard, StopCause } from './batchState';
import { BatchStop, CORETAX_CHANGED, LIST_CHANGED, PAGE_TIMEOUT, SESSION_ENDED, STOPPED_BY_USER } from './batchStop';
import { columnCount, currentPage, dataRows, isPdfButton, paginatorButton, rowPdfButtons } from './documentList';
import type { CatcherProblem, DocumentResponse } from './envelope';
import { errorMessage } from './errors';
import { ListWatch, type ListSeen } from './listWatch';
import { batchSubfolder, type NamingFn } from './naming';
import { pathOf } from './url';
import type { DocumentWriter } from './writer';

/** Spec §6: a Document that does not answer within 30 s fails with "waktu habis". */
export const DOCUMENT_LIMIT_MS = 30_000;
/** Spec §6: this many failed Documents in a row pause the Batch. */
export const FAILURES_BEFORE_PAUSE = 5;
/** How often the card re-checks folder access while it waits for the folder page. */
export const ACCESS_POLL_MS = 1_000;

export type { CatcherProblem, ListGuard, ListSeen };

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
  /** The latest response of each list, without arming; [] when the page does not answer. */
  peekLists(): Promise<ListSeen[]>;
  /** Resolves with the first problem seen since `arm`; stays pending while there is none. */
  problem(): Promise<CatcherProblem>;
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
  /** Batch subfolder format, from settings (spec §8). */
  subfolderFormat: string;
  /** The tab's address; a change stops the Batch (spec §5). */
  address(): string;
  /** Spec §6 pause: resolves on "Lanjutkan". "Hentikan" aborts `BatchRun.signal` instead. */
  askToContinue(): Promise<void>;
}

/**
 * How a Batch ended, as plain data: the end report's retry and a Batch record
 * (spec §10) both start from it.
 */
export interface BatchOutcome {
  end: 'finished' | 'stopped';
  /** Set when `end` is 'stopped'. */
  cause?: StopCause;
  reason?: string;
  scope: BatchScope;
  folder: string;
  subfolder: string;
  failures: BatchFailure[];
  /** `FileName`s saved, for the duplicate rule. */
  savedFileNames: string[];
  /** The list the Batch walked; null when it never started. */
  guard: ListGuard | null;
}

/** Where a resumed Batch picks up (spec §10), from its Batch record. */
export interface BatchResume {
  progress: BatchProgress;
  subfolder: string;
  /** The list the Batch walked; a different filter, sort or page size stops it. */
  guard: ListGuard;
}

export interface BatchRun {
  table: HTMLTableElement;
  scope: BatchScope;
  /** Set when resuming an interrupted Batch. */
  resume?: BatchResume;
  /** "Hentikan": the Batch stops before the next Document. */
  signal: AbortSignal;
}

/** Runs one Batch to its end, reporting every step through `emit`. Never throws. */
export async function runBatch(run: BatchRun, deps: BatchDeps, emit: (event: BatchEvent) => void): Promise<BatchOutcome> {
  emit({ type: 'checking', scope: run.scope });
  const outcome: BatchOutcome = { end: 'stopped', scope: run.scope, folder: '', subfolder: '', failures: [], savedFileNames: [], guard: null };

  const folder = await waitForAccess(run, deps, emit);
  if (folder === null) return stop(outcome, emit, new BatchStop('user', STOPPED_BY_USER));

  const resume = run.resume?.progress;
  const subfolder = run.resume?.subfolder ?? batchSubfolder({ title: deps.pageTitle(), at: deps.now(), format: deps.subfolderFormat });
  Object.assign(outcome, { folder, subfolder });
  if (resume) Object.assign(outcome, { failures: [...resume.failures], savedFileNames: [...resume.savedFileNames] });
  const ctx = context(run, deps, emit, outcome, watchList(deps, run.table, run.resume?.guard ?? null));
  await deps.catcher.arm();
  try {
    await settled(ctx);
    // Spec §10: a resumed Batch rewinds to page 1 and clicks next up to its page.
    if (run.scope === 'all' || resume) await rewind(ctx);
    ctx.page = currentPage(run.table);
    while (resume && ctx.page < resume.page) {
      if (run.signal.aborted) throw new BatchStop('user', STOPPED_BY_USER);
      if (!(await turnPage(ctx, 'next'))) throw new BatchStop('list-changed', LIST_CHANGED);
    }
    if (resume && ctx.page !== resume.page) throw new BatchStop('list-changed', LIST_CHANGED);
    ctx.watch.expectPage(ctx.page);

    // A resumed Batch continues after the last finished row of its page.
    let processed = resume?.processed ?? 0;
    let startRow = resume?.row ?? 0;
    let total = estimateTotal(ctx, processed - startRow);
    emit({ type: 'started', scope: run.scope, total, page: ctx.page, folder, subfolder, ...(resume ? { carried: resume } : {}) });
    emit({ type: 'guard', guard: ctx.watch.guard() });

    for (;;) {
      const rows = dataRows(run.table).length;
      for (let row = startRow; row < rows; row++) {
        if (run.signal.aborted) throw new BatchStop('user', STOPPED_BY_USER);
        await fetchRow(row, ctx);
        emit({ type: 'row-done', row: row + 1 });
        processed++;
        const next = estimateTotal(ctx, processed - row - 1);
        if (next !== total) emit({ type: 'total', total: (total = next) });
      }
      startRow = 0;
      if (run.scope !== 'all' || !paginatorButton(run.table, 'next')) break;
      await pauseIfDue(ctx);
      if (!(await turnPage(ctx, 'next'))) break;
      if (run.signal.aborted) throw new BatchStop('user', STOPPED_BY_USER);
      emit({ type: 'page', page: ctx.page });
      emit({ type: 'guard', guard: ctx.watch.guard() });
      const next = estimateTotal(ctx, processed);
      if (next !== total) emit({ type: 'total', total: (total = next) });
    }

    const reported = ctx.watch.totalRecords;
    if (run.scope === 'all' && reported !== null && reported !== processed) {
      emit({ type: 'mismatch', totalRecords: reported, processed });
    }
    return finish(outcome, emit);
  } catch (error) {
    return stop(outcome, emit, error);
  } finally {
    outcome.guard = ctx.watch.guard();
    await deps.catcher.disarm();
  }
}

/**
 * "Coba lagi yang gagal" (spec §11): fetches only the Documents in
 * `previous.failures` again, by (page, row, Document), into the same
 * subfolder. Stops like a Batch if the list is no longer the one walked.
 */
export async function retryFailures(
  previous: BatchOutcome,
  run: BatchRun,
  deps: BatchDeps,
  emit: (event: BatchEvent) => void,
): Promise<BatchOutcome> {
  const failures = [...previous.failures].sort((a, b) => a.page - b.page || a.row - b.row || a.document - b.document);
  const outcome: BatchOutcome = { ...previous, end: 'stopped', cause: undefined, reason: undefined, failures: [], savedFileNames: [...previous.savedFileNames] };

  const folder = await waitForAccess(run, deps, emit);
  if (folder === null) return stop(outcome, emit, new BatchStop('user', STOPPED_BY_USER));
  emit({ type: 'retrying', count: failures.length });

  const watch = watchList(deps, run.table, previous.guard);
  const ctx = context(run, deps, emit, outcome, watch);
  await deps.catcher.arm();
  try {
    await settled(ctx);
    ctx.page = currentPage(run.table);
    ctx.watch.expectPage(ctx.page);
    for (const failure of failures) {
      if (run.signal.aborted) throw new BatchStop('user', STOPPED_BY_USER);
      // "Halaman ini saja" never touches the paginator (spec §5).
      if (failure.page !== ctx.page && run.scope !== 'all') throw new BatchStop('list-changed', LIST_CHANGED);
      while (ctx.page !== failure.page) {
        if (!(await turnPage(ctx, ctx.page < failure.page ? 'next' : 'prev'))) throw new BatchStop('list-changed', LIST_CHANGED);
        emit({ type: 'page', page: ctx.page });
      }
      await fetchDocument(failure.row - 1, failure.document - 1, ctx);
    }
    return finish(outcome, emit);
  } catch (error) {
    return stop(outcome, emit, error);
  } finally {
    outcome.guard = ctx.watch.guard();
    await deps.catcher.disarm();
  }
}

function watchList(deps: BatchDeps, table: HTMLTableElement, guard: ListGuard | null): ListWatch {
  return new ListWatch({ address: () => deps.address(), takeLists: () => deps.catcher.takeLists() }, table, guard);
}

function context(run: BatchRun, deps: BatchDeps, emit: (event: BatchEvent) => void, outcome: BatchOutcome, watch: ListWatch): RowContext {
  const savedFileNames = new Set(outcome.savedFileNames);
  return {
    run,
    deps,
    outcome,
    watch,
    subfolder: outcome.subfolder,
    savedFileNames,
    page: 1,
    failuresInRow: 0,
    pauseDue: null,
    emit(event) {
      if (event.type === 'failed') {
        const { type: _type, ...failure } = event;
        outcome.failures.push(failure);
      }
      if (event.type === 'saved') outcome.savedFileNames = [...savedFileNames];
      emit(event);
    },
  };
}

function finish(outcome: BatchOutcome, emit: (event: BatchEvent) => void): BatchOutcome {
  outcome.end = 'finished';
  emit({ type: 'finished' });
  return outcome;
}

function stop(outcome: BatchOutcome, emit: (event: BatchEvent) => void, error: unknown): BatchOutcome {
  const known =
    error instanceof BatchStop
      ? error
      : error instanceof Error && error.message === PAGE_TIMEOUT
        ? new BatchStop('page-timeout', PAGE_TIMEOUT)
        : new BatchStop('error', errorMessage(error));
  Object.assign(outcome, { end: 'stopped', cause: known.stopCause, reason: known.message });
  emit({ type: 'stopped', cause: known.stopCause, reason: known.message, ...(known.report ? { report: known.report } : {}) });
  return outcome;
}

/** Waits for the list to settle (spec §6), unless the catcher reports a problem first. */
async function settled(ctx: RowContext) {
  const { deps, run } = ctx;
  const settling = deps.settle(run.table);
  settling.catch(() => {}); // a later page-limit rejection after a problem won is not news
  const problem = await Promise.race([settling.then(() => null), deps.catcher.problem()]);
  if (problem) throw problemStop(problem, ctx);
  ctx.watch.check();
}

function problemStop(problem: CatcherProblem, ctx: RowContext): BatchStop {
  if (problem.kind === 'session') return new BatchStop('session', SESSION_ENDED);
  return new BatchStop('unrecognised', CORETAX_CHANGED, {
    path: pathOf(ctx.deps.address()),
    fields: problem.fields,
    columns: columnCount(ctx.run.table),
  });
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
  const { run, watch } = ctx;
  await settled(ctx);
  const button = paginatorButton(run.table, direction);
  if (!button) return false;
  const from = currentPage(run.table);
  const to = direction === 'next' ? from + 1 : from - 1;
  watch.moving = true;
  button.click();
  try {
    await settled(ctx);
  } finally {
    watch.moving = false;
  }
  if (currentPage(run.table) !== to) throw new BatchStop('list-changed', LIST_CHANGED);
  ctx.page = to;
  watch.expectPage(to);
  return true;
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
  /** Emits and keeps `outcome` up to date. */
  emit: (event: BatchEvent) => void;
  outcome: BatchOutcome;
  subfolder: string;
  savedFileNames: Set<string>;
  watch: ListWatch;
  /** 1-based page the Batch is on. */
  page: number;
  /** Spec §6: failed Documents since the last success or "Lanjutkan". */
  failuresInRow: number;
  /**
   * The last failure's reason once `failuresInRow` reached the pause: the Batch
   * pauses before the next Document, so the last Document ends the Batch instead.
   */
  pauseDue: string | null;
}

/** Fetches every Document of one row, top to bottom; the row is found again by index each time. */
async function fetchRow(rowIndex: number, ctx: RowContext) {
  const row = rowIndex + 1;
  const buttons = rowPdfButtons(dataRows(ctx.run.table)[rowIndex]);
  if (!buttons.some((b) => !b.disabled)) return ctx.emit({ type: 'no-document', row });

  for (let index = 0; index < buttons.length; index++) {
    if (buttons[index]!.disabled) continue;
    if (ctx.run.signal.aborted) throw new BatchStop('user', STOPPED_BY_USER);
    await fetchDocument(rowIndex, index, ctx);
  }
}

async function fetchDocument(rowIndex: number, buttonIndex: number, ctx: RowContext) {
  const { deps, emit, page } = ctx;
  const row = rowIndex + 1;
  const document = buttonIndex + 1;

  await pauseIfDue(ctx);
  await settled(ctx);
  // e-Faktur re-renders rows after each download: take the button again and re-check §3.
  const rowElement = dataRows(ctx.run.table)[rowIndex];
  const buttons = rowPdfButtons(rowElement);
  const button = buttons[buttonIndex];
  const at = { page, row, document, pdfButtons: buttons.length };
  if (!rowElement || !button || button.disabled || !isPdfButton(button)) {
    return emit({ type: 'failed', ...at, reason: 'Tombol PDF tidak ditemukan lagi' });
  }

  emit({ type: 'document', row, document });
  const pending = deps.catcher.awaitDocument(DOCUMENT_LIMIT_MS);
  button.click();
  const response = await Promise.race([pending, deps.catcher.problem()]);
  if (response && response.kind !== 'document') throw problemStop(response, ctx);

  // Spec §6: a timeout, a server error or an empty PDF counts towards the pause.
  if (!response) return documentFailed(ctx, { ...at, reason: 'waktu habis' });
  const fileName = response.fileName ? { fileName: response.fileName } : {};
  if (!response.ok || !response.content) {
    return documentFailed(ctx, { ...at, ...fileName, reason: response.message || 'Coretax tidak mengirim dokumen' });
  }
  ctx.failuresInRow = 0;
  if (response.fileName && ctx.savedFileNames.has(response.fileName)) {
    return emit({ type: 'duplicate', row, document, name: response.fileName });
  }

  const { name, fallback } = deps.naming({ fileName: response.fileName, row: rowElement });
  const result = await deps.writer.write({ subfolder: ctx.subfolder, name, base64: response.content });
  if (!result.ok) return emit({ type: 'failed', ...at, ...fileName, reason: `Gagal menyimpan: ${result.error}` });
  if (response.fileName) ctx.savedFileNames.add(response.fileName);
  if (fallback) emit({ type: 'name-fallback', ...at, ...fileName, reason: fallback });
  emit({ type: 'saved', row, document, name: result.name, fileName: response.fileName });
}

/** Records a failed Document; the fifth in a row pauses the Batch before the next Document. */
function documentFailed(ctx: RowContext, failure: BatchFailure) {
  ctx.emit({ type: 'failed', ...failure });
  if (++ctx.failuresInRow >= FAILURES_BEFORE_PAUSE) ctx.pauseDue = failure.reason;
}

/** Spec §6 pause, when due: waits for "Lanjutkan"; "Hentikan" stops the Batch. */
async function pauseIfDue(ctx: RowContext) {
  const reason = ctx.pauseDue;
  if (reason === null) return;
  ctx.pauseDue = null;
  ctx.emit({ type: 'paused', message: reason });
  const signal = ctx.run.signal;
  const stopped = new Promise<'stop'>((resolve) => {
    if (signal.aborted) resolve('stop');
    signal.addEventListener('abort', () => resolve('stop'), { once: true });
  });
  if ((await Promise.race([ctx.deps.askToContinue(), stopped])) === 'stop') throw new BatchStop('user', STOPPED_BY_USER);
  ctx.failuresInRow = 0;
  ctx.emit({ type: 'resumed' });
}
