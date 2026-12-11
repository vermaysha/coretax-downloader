// Service worker (spec §2): writes files and checks folder permission. It keeps
// no Batch state; each write stands alone.
import { loadFolder, saveFolder } from '@/utils/folderStore';
import type { ExtensionMessage } from '@/utils/messages';
import { createFolderWriter, type DocumentWriter } from '@/utils/writer';

export default defineBackground(() => {
  // Ticket 23: choose the Downloads fallback writer where there is no picker.
  const writer: DocumentWriter = createFolderWriter(loadFolder);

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
        writer.access().then(sendResponse, () => sendResponse({ state: 'none' }));
        return true;
      case 'ctd:write-document':
        writer.write(message.request).then(sendResponse);
        return true;
      default:
        return false;
    }
  });

  // Test seam (e2e build only): seed "the picked folder" with an OPFS directory,
  // because Playwright cannot drive the folder picker (spec §13).
  if (import.meta.env.MODE === 'e2e') {
    Object.assign(globalThis, {
      ctdTest: {
        async seedOpfsFolder(name: string) {
          const root = await navigator.storage.getDirectory();
          await saveFolder(await root.getDirectoryHandle(name, { create: true }));
        },
      },
    });
  }
});
