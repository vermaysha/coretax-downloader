// One Batch per tab (spec §3): starts the runner with the real dependencies and
// shows the card while it runs and after it ends. Keeps the last Batch's
// outcome while its report card is open, for "Coba lagi yang gagal".
// Spec §10: keeps the Batch record of the running Batch up to date, guards the
// tab with `beforeunload`, and resumes an interrupted Batch from its record.

import { mount, unmount } from 'svelte';
import { writable, type Readable } from 'svelte/store';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { createShadowRootUi, type ShadowRootContentScriptUi } from 'wxt/utils/content-script-ui/shadow-root';
import type { BatchRequest } from '@/utils/batch';
import {
  deleteBatchRecord,
  loadBatchRecord,
  recordAfterRetry,
  recordFromView,
  resumeOffer,
  saveBatchRecord,
  type BatchRecord,
  type ResumeOffer,
} from '@/utils/batchRecord';
import { retryFailures, runBatch, type BatchDeps, type BatchOutcome } from '@/utils/batchRunner';
import { initialView, reduceBatch, type BatchEvent, type BatchView } from '@/utils/batchState';
import type { BatchStatus, ConfirmDownloadsWarningMessage, ShowLastDownloadMessage } from '@/utils/messages';
import { openFolderPage, requestFolderAccess, writeDocument } from '@/utils/messages';
import { detectSaveRoute, type SaveRoute } from '@/utils/saveRoute';
import { DEFAULT_SUBFOLDER_FORMAT, originalName } from '@/utils/naming';
import { loadListNaming, loadSubfolderFormat, namingFor } from '@/utils/settings';
import { settle } from '@/utils/settle';
import { shapeReportText } from '@/utils/shapeReport';
import BatchCard from './BatchCard.svelte';
import { createCatcherPort } from './catcherPort';

/** The page heading, for the card title and the Batch subfolder (spec §8). */
export function pageTitle(): string {
  return document.querySelector('h1')?.textContent?.trim() || document.title.trim() || 'Coretax';
}

/** The Batch running in this tab, for the Batch buttons (spec §11). */
export interface RunningBatch {
  table: HTMLTableElement;
  processed: number;
  total: number;
}

export function createBatchController(ctx: ContentScriptContext) {
  const running = writable<RunningBatch | null>(null);
  const catcher = createCatcherPort();
  const view = writable<BatchView>(initialView());
  let current: { key: string; abort: AbortController } | null = null;
  /** The ended Batch whose report card is open: request and outcome, for the retry. */
  let ended: { request: BatchRequest; outcome: BatchOutcome } | null = null;
  /** "Lanjutkan" on the pause card. */
  let proceed: (() => void) | null = null;
  let latest: BatchView = initialView();
  let card: ShadowRootContentScriptUi<ReturnType<typeof mount>> | null = null;
  const route = writable<SaveRoute>('folder');
  let currentRoute: SaveRoute = 'folder';
  view.subscribe((v) => (latest = v));

  const deps: BatchDeps = {
    catcher,
    writer: {
      access: () => requestFolderAccess(currentRoute),
      write: (request) => writeDocument(request, currentRoute),
    },
    naming: originalName,
    subfolderFormat: DEFAULT_SUBFOLDER_FORMAT,
    settle: (table) => settle(table),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    openFolderPage,
    pageTitle,
    now: () => new Date(),
    address: () => location.origin + location.pathname,
    askToContinue: () => new Promise<void>((resolve) => (proceed = resolve)),
  };

  async function showCard() {
    if (card) return;
    const title = pageTitle();
    card = await createShadowRootUi(ctx, {
      name: 'ctd-batch-card',
      position: 'inline',
      anchor: document.body,
      append: 'last',
      onMount: (container) =>
        mount(BatchCard, {
          target: container,
          props: {
            view,
            title,
            onStop: () => current?.abort.abort(),
            onClose: closeCard,
            onContinue: () => {
              proceed?.();
              proceed = null;
            },
            onRetry: () => void retry(),
            onCopyReport: copyReport,
            onOpenFolderPage: openFolderPage,
            route,
            // The runner polls access, so the Batch goes on at its next check.
            onConfirmDownloadsWarning: () =>
              void browser.runtime.sendMessage({ type: 'ctd:confirm-downloads-warning' } satisfies ConfirmDownloadsWarningMessage),
            onShowFolder: () =>
              void browser.runtime.sendMessage({ type: 'ctd:show-last-download' } satisfies ShowLastDownloadMessage),
          },
        }),
      onRemove: (app) => {
        if (app) unmount(app);
      },
    });
    card.mount();
  }

  function closeCard() {
    if (current) return; // the card stays while a Batch runs
    card?.remove();
    card = null;
    ended = null;
    view.set(initialView());
  }

  /** Copies "Salin info untuk laporan"; false when the clipboard refused. */
  async function copyReport(): Promise<boolean> {
    if (!latest.report) return false;
    try {
      await navigator.clipboard.writeText(shapeReportText(latest.report, browser.runtime.getManifest().version));
      return true;
    } catch {
      return false;
    }
  }

  /** Spec §10: the browser asks before a reload or close cuts the Batch. */
  function guardUnload(event: BeforeUnloadEvent) {
    event.preventDefault();
    event.returnValue = '';
  }

  /** Writes of the Batch record, in order. */
  let recordWrites: Promise<void> = Promise.resolve();
  function queueRecordWrite(write: () => Promise<void>) {
    recordWrites = recordWrites.then(write).catch(() => {}); // a lost write only costs resuming from an earlier row
  }

  /** Keeps the record of a running Batch: where it is and what it has done. */
  function keepRecord(key: string) {
    const v = latest;
    queueRecordWrite(async () => {
      if (v.phase === 'finished') return deleteBatchRecord(key);
      const record = recordFromView(key, v, Date.now());
      if (record) await saveBatchRecord(record);
    });
  }

  /** "Coba lagi yang gagal" walks only failures: it updates the outcome in the record, not its place. */
  function keepRetriedRecord(record: BatchRecord) {
    const v = latest;
    queueRecordWrite(() => saveBatchRecord(recordAfterRetry(record, v, Date.now())));
  }

  /** Runs a Batch or a retry as the one Batch of this tab. */
  async function drive(request: BatchRequest, fresh: boolean, go: (deps: BatchDeps, signal: AbortSignal) => Promise<BatchOutcome>) {
    if (current) return; // one Batch per tab
    const abort = new AbortController();
    current = { key: request.key, abort };
    ended = null;
    if (fresh) view.set(initialView());
    running.set({ table: request.table, processed: latest.processed, total: latest.total });
    window.addEventListener('beforeunload', guardUnload);
    try {
      currentRoute = await detectSaveRoute();
      route.set(currentRoute);
      await showCard();
      // Settings are read when the Batch starts (spec §8, §9).
      const [naming, subfolderFormat] = await Promise.all([loadListNaming(request.key), loadSubfolderFormat()]);
      const outcome = await go({ ...deps, naming: namingFor(naming), subfolderFormat }, abort.signal);
      ended = { request, outcome };
    } finally {
      window.removeEventListener('beforeunload', guardUnload);
      current = null;
      proceed = null;
      running.set(null);
    }
  }

  /** `keep` updates the Batch record after each event. */
  function emit(request: BatchRequest, keep: () => void = () => keepRecord(request.key)) {
    return (event: BatchEvent) => {
      view.update((v) => reduceBatch(v, event));
      running.set({ table: request.table, processed: latest.processed, total: latest.total });
      keep();
    };
  }

  function start(request: BatchRequest) {
    return drive(request, true, (batchDeps, signal) =>
      runBatch({ table: request.table, scope: request.scope, signal }, batchDeps, emit(request)),
    );
  }

  /** What the Batch button offers for a Document List (spec §10); nothing while a Batch runs. */
  async function offer(key: string): Promise<ResumeOffer> {
    if (current) return { state: 'none' };
    const [record, lists] = await Promise.all([loadBatchRecord(key), catcher.peekLists()]);
    return resumeOffer(record, { address: deps.address(), lists }, Date.now());
  }

  /** "Lanjutkan Batch sebelumnya": only while the guard still holds. */
  async function resume(request: BatchRequest) {
    const found = await offer(request.key);
    if (found.state !== 'resumable') return;
    const { record } = found;
    return drive({ ...request, scope: record.scope }, true, (batchDeps, signal) =>
      runBatch(
        {
          table: request.table,
          scope: record.scope,
          signal,
          resume: { progress: record.progress, subfolder: record.subfolder, guard: record.guard },
        },
        batchDeps,
        emit({ ...request, scope: record.scope }),
      ),
    );
  }

  /** "Mulai baru": forgets the record, then starts a new Batch. */
  async function startNew(request: BatchRequest) {
    if (current) return;
    await deleteBatchRecord(request.key);
    return start(request);
  }

  /**
   * "Coba lagi yang gagal": only while the report card of the last Batch is open
   * (spec §10). A stopped Batch keeps its record; the retry's results go into it.
   */
  async function retry() {
    const last = ended;
    if (!last || !last.outcome.failures.length || current) return;
    const record = await loadBatchRecord(last.request.key).catch(() => null);
    const keep = record ? () => keepRetriedRecord(record) : () => {};
    return drive(last.request, false, (batchDeps, signal) =>
      retryFailures(last.outcome, { table: last.request.table, scope: last.request.scope, signal }, batchDeps, emit(last.request, keep)),
    );
  }

  ctx.onInvalidated(() => {
    current?.abort.abort();
    card?.remove();
  });

  return {
    start,
    offer,
    resume,
    startNew,
    running: running as Readable<RunningBatch | null>,
    /** The Batch in this tab, for the popup; null when none is running. */
    status(): BatchStatus | null {
      if (!current) return null;
      return { key: current.key, phase: latest.phase, processed: latest.processed, total: latest.total };
    },
  };
}
