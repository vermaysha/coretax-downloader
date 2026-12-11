// Service worker (spec §2): writes files and checks folder permission. It keeps
// no Batch state; each write stands alone.
import { confirmFallbackWarning, createChromeDownloadsPort, showLastDownload } from '@/utils/downloadsPort';
import { sweepExpiredRecords } from '@/utils/batchRecord';
import { loadFolder, saveFolder } from '@/utils/folderStore';
import type { ExtensionMessage } from '@/utils/messages';
import { HIDE_PICKER_TEST_KEY, type SaveRoute } from '@/utils/saveRoute';
import { createDownloadsWriter, createFolderWriter, type DocumentWriter } from '@/utils/writer';

export default defineBackground(() => {
  // The sender detects the route (the worker has no window); the folder route
  // never touches the downloads permission (spec §7).
  const writers: Record<SaveRoute, DocumentWriter> = {
    folder: createFolderWriter(loadFolder),
    downloads: createDownloadsWriter(createChromeDownloadsPort()),
  };
  const writerFor = (route: SaveRoute | undefined) => writers[route ?? 'folder'];

  // Batch records older than 7 days go in the background, not only when read (spec §10).
  const sweep = () => void sweepExpiredRecords().catch(() => {});
  browser.runtime.onInstalled.addListener(sweep);
  browser.runtime.onStartup.addListener(sweep);

  browser.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
    switch (message?.type) {
      case 'ctd:open-settings':
        // action.openPopup may be refused (no focused window, older Chrome); the
        // popup stays reachable from the toolbar icon, so ignore the failure.
        browser.action.openPopup().catch(() => {});
        return false;
      case 'ctd:open-folder-page':
        void browser.tabs.create({ url: browser.runtime.getURL('/folder.html') });
        return false;
      case 'ctd:folder-access':
        writerFor(message.route)
          .access()
          .then(sendResponse, () => sendResponse({ state: 'none' }));
        return true;
      case 'ctd:write-document':
        writerFor(message.route).write(message.request).then(sendResponse);
        return true;
      case 'ctd:confirm-downloads-warning':
        confirmFallbackWarning().then(() => sendResponse(true));
        return true;
      case 'ctd:show-last-download':
        void showLastDownload().catch(() => {});
        return false;
      default:
        return false;
    }
  });

  // Test seam (e2e build only): seed "the picked folder" with an OPFS directory,
  // because Playwright cannot drive the folder picker (spec §13).
  if (import.meta.env.MODE === 'e2e') {
    Object.assign(globalThis, {
      ctdTest: {
        async hideFolderPicker() {
          await browser.storage.local.set({ [HIDE_PICKER_TEST_KEY]: true });
        },
        async seedOpfsFolder(name: string) {
          const root = await navigator.storage.getDirectory();
          await saveFolder(await root.getDirectoryHandle(name, { create: true }));
        },
      },
    });
  }
});
