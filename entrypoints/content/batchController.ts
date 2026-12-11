// One Batch per tab (spec §3): starts the runner with the real dependencies and
// shows the card while it runs and after it ends.

import { mount, unmount } from 'svelte';
import { writable, type Readable } from 'svelte/store';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { createShadowRootUi, type ShadowRootContentScriptUi } from 'wxt/utils/content-script-ui/shadow-root';
import type { BatchRequest } from '@/utils/batch';
import { runBatch, type BatchDeps } from '@/utils/batchRunner';
import { initialView, reduceBatch, type BatchView } from '@/utils/batchState';
import type { BatchStatus, ConfirmDownloadsWarningMessage, ShowLastDownloadMessage } from '@/utils/messages';
import { openFolderPage, requestFolderAccess, writeDocument } from '@/utils/messages';
import { detectSaveRoute, type SaveRoute } from '@/utils/saveRoute';
import { originalName } from '@/utils/naming';
import { loadListNaming, loadSubfolderFormat, namingFor } from '@/utils/settings';
import { settle } from '@/utils/settle';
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
    view.set(initialView());
  }

  async function start(request: BatchRequest) {
    if (current) return; // one Batch per tab
    const abort = new AbortController();
    current = { key: request.key, abort };
    view.set(initialView());
    running.set({ table: request.table, processed: 0, total: 0 });
    try {
      currentRoute = await detectSaveRoute();
      route.set(currentRoute);
      await showCard();
      // Settings are read when the Batch starts (spec §8, §9).
      const [naming, subfolderFormat] = await Promise.all([loadListNaming(request.key), loadSubfolderFormat()]);
      const batchDeps: BatchDeps = { ...deps, naming: namingFor(naming), subfolderFormat };
      await runBatch({ table: request.table, scope: request.scope, signal: abort.signal }, batchDeps, (event) => {
        view.update((v) => reduceBatch(v, event));
        running.set({ table: request.table, processed: latest.processed, total: latest.total });
      });
    } finally {
      current = null;
      running.set(null);
    }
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
