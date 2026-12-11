// One Batch per tab (spec §3): starts the runner with the real dependencies and
// shows the card while it runs and after it ends. Keeps the last Batch's
// outcome while its report card is open, for "Coba lagi yang gagal".

import { mount, unmount } from 'svelte';
import { writable, type Readable } from 'svelte/store';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { createShadowRootUi, type ShadowRootContentScriptUi } from 'wxt/utils/content-script-ui/shadow-root';
import type { BatchRequest } from '@/utils/batch';
import { retryFailures, runBatch, type BatchDeps, type BatchOutcome } from '@/utils/batchRunner';
import { initialView, reduceBatch, type BatchEvent, type BatchView } from '@/utils/batchState';
import type { BatchStatus, ConfirmDownloadsWarningMessage, ShowLastDownloadMessage } from '@/utils/messages';
import { openFolderPage, requestFolderAccess, writeDocument } from '@/utils/messages';
import { detectSaveRoute, type SaveRoute } from '@/utils/saveRoute';
import { originalName } from '@/utils/naming';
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

  /** Runs a Batch or a retry as the one Batch of this tab. */
  async function drive(request: BatchRequest, fresh: boolean, go: (deps: BatchDeps, signal: AbortSignal) => Promise<BatchOutcome>) {
    if (current) return; // one Batch per tab
    const abort = new AbortController();
    current = { key: request.key, abort };
    ended = null;
    if (fresh) view.set(initialView());
    running.set({ table: request.table, processed: latest.processed, total: latest.total });
    try {
      currentRoute = await detectSaveRoute();
      route.set(currentRoute);
      await showCard();
      // Settings are read when the Batch starts (spec §8, §9).
      const [naming, subfolderFormat] = await Promise.all([loadListNaming(request.key), loadSubfolderFormat()]);
      const outcome = await go({ ...deps, naming: namingFor(naming), subfolderFormat }, abort.signal);
      ended = { request, outcome };
    } finally {
      current = null;
      proceed = null;
      running.set(null);
    }
  }

  function emit(request: BatchRequest) {
    return (event: BatchEvent) => {
      view.update((v) => reduceBatch(v, event));
      running.set({ table: request.table, processed: latest.processed, total: latest.total });
    };
  }

  function start(request: BatchRequest) {
    return drive(request, true, (batchDeps, signal) =>
      runBatch({ table: request.table, scope: request.scope, signal }, batchDeps, emit(request)),
    );
  }

  /** "Coba lagi yang gagal": only while the report card of the last Batch is open (spec §10). */
  function retry() {
    const last = ended;
    if (!last || !last.outcome.failures.length) return;
    return drive(last.request, false, (batchDeps, signal) =>
      retryFailures(last.outcome, { table: last.request.table, scope: last.request.scope, signal }, batchDeps, emit(last.request)),
    );
  }

  ctx.onInvalidated(() => {
    current?.abort.abort();
    card?.remove();
  });

  return {
    start,
    running: running as Readable<RunningBatch | null>,
    /** The Batch in this tab, for the popup; null when none is running. */
    status(): BatchStatus | null {
      if (!current) return null;
      return { key: current.key, phase: latest.phase, processed: latest.processed, total: latest.total };
    },
  };
}
