import { CORETAX_MATCH } from '@/utils/coretax';
import { hasUnrecognisedPdfHints } from '@/utils/documentList';
import { folderSummary, requestFolderAccess } from '@/utils/messages';
import { headerTexts, rowTexts } from '@/utils/naming';
import { loadListNaming } from '@/utils/settings';
import { dataRows } from '@/utils/batchRunner';
import type { ExtensionMessage, ListsReport, OpenSettingsMessage } from '@/utils/messages';
import { createBatchController } from './batchController';
import { startBatchButtons } from './batchButtons';

export default defineContentScript({
  matches: [CORETAX_MATCH],
  runAt: 'document_start',
  async main(ctx) {
    // The catcher runs in the page's main world (spec §2).
    await injectScript('/catcher.js', { keepInDom: true });

    const batches = createBatchController(ctx);
    const buttons = startBatchButtons(ctx, {
      onStart: (request) => void batches.start(request),
      onResume: (request) => void batches.resume(request),
      onStartNew: (request) => void batches.startNew(request),
      loadOffer: async (key) => {
        const offer = await batches.offer(key);
        if (offer.state === 'resumable') return { state: 'resumable', label: offer.label };
        if (offer.state === 'blocked') return { state: 'blocked', reason: offer.reason };
        return { state: 'none' };
      },
      running: batches.running,
      onOpenSettings: () => {
        void browser.runtime.sendMessage({ type: 'ctd:open-settings' } satisfies OpenSettingsMessage);
      },
      loadFolder: async () => folderSummary(await requestFolderAccess()),
      loadNaming: async (key) => {
        const naming = await loadListNaming(key);
        return naming.mode === 'kolom' ? `per kolom (${naming.columns.join(', ')})` : 'asli';
      },
    });

    /** The detection report for the popup; the resume check waits for the page's catcher. */
    async function listsReport(): Promise<ListsReport> {
      const lists = await Promise.all(
        buttons.lists().map(async ({ list, key }) => {
          const first = dataRows(list.table)[0];
          const offer = await batches.offer(key).catch(() => null);
          return {
            key,
            rows: list.table.tBodies[0]?.rows.length ?? 0,
            headers: headerTexts(list.table),
            firstRow: first ? rowTexts(first) : null,
            resumable:
              offer?.state === 'resumable' ? { processed: offer.record.progress.processed, total: offer.record.total } : null,
          };
        }),
      );
      return { lists, unrecognisedPdfHints: hasUnrecognisedPdfHints(document), batch: batches.status() };
    }

    browser.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
      if (message?.type !== 'ctd:get-lists') return false;
      void listsReport().then(sendResponse);
      return true;
    });

    // Test seam: the e2e build marks the page so Playwright can see the
    // content script ran. Never present in the store build.
    if (import.meta.env.MODE === 'e2e') {
      document.documentElement.dataset.ctdContentScript = 'ready';
    }
  },
});
