// Service worker (spec §2): writes files and checks folder permission.
import type { ExtensionMessage } from '@/utils/messages';

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message: ExtensionMessage) => {
    if (message?.type === 'ctd:open-settings') {
      // action.openPopup may be refused (no focused window, older Chrome); the
      // popup stays reachable from the toolbar icon, so ignore the failure.
      browser.action.openPopup().catch(() => {});
    }
    return false;
  });
});
