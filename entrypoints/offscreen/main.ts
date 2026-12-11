// Offscreen document, fallback route only (spec §7): the service worker cannot
// make blob URLs, so this page turns base64 into a Blob URL and later revokes it.
import type { OffscreenMessage } from '@/utils/downloadsPort';

browser.runtime.onMessage.addListener((message: OffscreenMessage, _sender, sendResponse) => {
  if (message?.target !== 'offscreen') return false;
  if (message.type === 'mint') {
    const binary = atob(message.base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    sendResponse(URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })));
  } else if (message.type === 'revoke') {
    URL.revokeObjectURL(message.url);
    sendResponse(true);
  }
  return false;
});
