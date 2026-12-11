// Keeps one Batch button per Document List on the page (spec §3, §11).

import { mount, unmount } from 'svelte';
import { derived, type Readable } from 'svelte/store';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { createShadowRootUi, type ShadowRootContentScriptUi } from 'wxt/utils/content-script-ui/shadow-root';
import type { BatchRequest, BatchScope } from '@/utils/batch';
import { watchDocumentLists, type DocumentList } from '@/utils/documentList';
import { documentListKey } from '@/utils/documentListKey';
import BatchButton, { type ButtonBatch, type ButtonOffer } from './BatchButton.svelte';
import type { RunningBatch } from './batchController';

export interface BatchButtonsOptions {
  /** "Mulai" was pressed on one list's popover. */
  onStart: (request: BatchRequest) => void;
  /** "Lanjutkan Batch sebelumnya" (spec §10). */
  onResume: (request: BatchRequest) => void;
  /** "Mulai baru": forget the Batch record and start. */
  onStartNew: (request: BatchRequest) => void;
  /** What the popover offers for a Document List key: a plain start, resume, or only "Mulai baru". */
  loadOffer: (key: string) => Promise<ButtonOffer>;
  onOpenSettings: () => void;
  /** One-line folder state for the popover summary. */
  loadFolder: () => Promise<string>;
  /** One-line naming summary for a Document List key. */
  loadNaming: (key: string) => Promise<string>;
  /** The Batch running in this tab, if any. */
  running: Readable<RunningBatch | null>;
}

interface Mounted {
  list: DocumentList;
  ui?: ShadowRootContentScriptUi<ReturnType<typeof mount>>;
  removed: boolean;
}

/** Spec §11: this list's button shows the count; the others are disabled. */
function buttonBatch(running: Readable<RunningBatch | null>, table: HTMLTableElement): Readable<ButtonBatch> {
  return derived(running, (r): ButtonBatch => {
    if (!r) return { state: 'idle' };
    if (r.table !== table) return { state: 'other' };
    return { state: 'mine', label: `⏳ ${r.processed}/${r.total}` };
  });
}

/**
 * Watches the page and mounts a Batch button in each Document List's toolbar
 * (or just above the table when it has none), removing it when the list goes.
 * Returns the current lists, in page order, for the popup's report.
 */
export function startBatchButtons(ctx: ContentScriptContext, options: BatchButtonsOptions) {
  const mounted = new Map<HTMLTableElement, Mounted>();
  let lists: DocumentList[] = [];

  const keyOf = (table: HTMLTableElement) =>
    documentListKey(location.href, lists.findIndex((l) => l.table === table));

  async function add(list: DocumentList) {
    const entry: Mounted = { list, removed: false };
    mounted.set(list.table, entry);
    const ui = await createShadowRootUi(ctx, {
      name: 'ctd-batch-button',
      position: 'inline',
      anchor: list.toolbar ?? list.table,
      append: list.toolbar ? 'last' : 'before',
      onMount: (container) =>
        mount(BatchButton, {
          target: container,
          props: {
            loadNaming: () => options.loadNaming(keyOf(list.table)),
            loadFolder: options.loadFolder,
            batch: buttonBatch(options.running, list.table),
            onStart: (scope: BatchScope) =>
              options.onStart({ key: keyOf(list.table), table: list.table, scope }),
            onResume: () => options.onResume({ key: keyOf(list.table), table: list.table, scope: 'all' }),
            onStartNew: (scope: BatchScope) =>
              options.onStartNew({ key: keyOf(list.table), table: list.table, scope }),
            loadOffer: () => options.loadOffer(keyOf(list.table)),
            onOpenSettings: options.onOpenSettings,
          },
        }),
      onRemove: (app) => {
        if (app) unmount(app);
      },
    });
    // The list may have gone while the UI was being created.
    if (entry.removed) return;
    entry.ui = ui;
    ui.mount();
  }

  function remove(entry: Mounted) {
    entry.removed = true;
    entry.ui?.remove();
    mounted.delete(entry.list.table);
  }

  const stop = watchDocumentLists(document, (next) => {
    lists = next;
    for (const entry of [...mounted.values()]) {
      const still = next.find((l) => l.table === entry.list.table);
      if (!still || still.toolbar !== entry.list.toolbar) remove(entry);
    }
    for (const list of next) if (!mounted.has(list.table)) void add(list);
  });
  ctx.onInvalidated(() => {
    stop();
    for (const entry of [...mounted.values()]) remove(entry);
  });

  return {
    /** The Document Lists on the page now, with their keys. */
    lists: () => lists.map((l) => ({ list: l, key: keyOf(l.table) })),
  };
}
