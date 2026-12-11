// PROTOTYPE, throwaway. Offscreen document: turns base64 into a blob URL for the service worker.
browser.runtime.onMessage.addListener((msg: any, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return false;
  if (msg.type === 'mint') {
    const bin = atob(msg.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    sendResponse(URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })));
  } else if (msg.type === 'write') {
    const parts = String(msg.filename).split('/');
    writePdf(parts.slice(0, -1).join(' - '), parts[parts.length - 1], msg.base64)
      .then(sendResponse, (e) => sendResponse({ ok: false, error: `${e?.name ?? ''} ${e?.message ?? e}` }));
    return true;
  } else if (msg.type === 'revoke') {
    URL.revokeObjectURL(msg.url);
    sendResponse(true);
  }
  return false;
});
