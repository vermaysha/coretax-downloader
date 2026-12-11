import { CORETAX_MATCH } from '@/utils/coretax';
import { hasUnrecognisedPdfHints } from '@/utils/documentList';
import type { ExtensionMessage, ListsReport, OpenSettingsMessage } from '@/utils/messages';
import { startBatchButtons } from './batchButtons';

export default defineContentScript({
  matches: [CORETAX_MATCH],
  runAt: 'document_start',
  async main(ctx) {
    // The catcher runs in the page's main world (spec §2).
    await injectScript('/catcher.js', { keepInDom: true });

    const buttons = startBatchButtons(ctx, {
      // Ticket 20 starts a Batch here. Until then "Mulai" only closes the popover.
      onStart: () => {},
      onOpenSettings: () => {
        void browser.runtime.sendMessage({ type: 'ctd:open-settings' } satisfies OpenSettingsMessage);
      },
    });

    browser.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
      if (message?.type !== 'ctd:get-lists') return false;
      const report: ListsReport = {
        lists: buttons.lists().map(({ list, key }) => ({ key, rows: list.table.tBodies[0]?.rows.length ?? 0 })),
        unrecognisedPdfHints: hasUnrecognisedPdfHints(document),
      };
      sendResponse(report);
      return false;
    });

    // Test seam: the e2e build marks the page so Playwright can see the
    // content script ran. Never present in the store build.
    if (import.meta.env.MODE === 'e2e') {
      document.documentElement.dataset.ctdContentScript = 'ready';
    }
  },
});
