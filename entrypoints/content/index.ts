import { CORETAX_MATCH } from '@/utils/coretax';

export default defineContentScript({
  matches: [CORETAX_MATCH],
  runAt: 'document_start',
  async main() {
    // The catcher runs in the page's main world (spec §2).
    await injectScript('/catcher.js', { keepInDom: true });

    // Test seam: the e2e build marks the page so Playwright can see the
    // content script ran. Never present in the store build.
    if (import.meta.env.MODE === 'e2e') {
      document.documentElement.dataset.ctdContentScript = 'ready';
    }
  },
});
