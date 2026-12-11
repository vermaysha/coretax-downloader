// PROTOTYPE, throwaway. Saves bytes handed over by the content script, by one of two routes:
// "offscreen": an offscreen document mints a blob URL; "data": a base64 data URL.
export default defineBackground(() => {
  let pageDownloads: Array<Record<string, unknown>> = [];
  const ownOrigin = browser.runtime.getURL('/').replace(/\/$/, '');

  // Downloads not started by this extension. byExtensionId proved unreliable in the first run
  // (our own downloads showed up without it), so our own blob/data URLs are excluded by URL.
  browser.downloads.onCreated.addListener((d) => {
    const url = d.url || '';
    if (url.startsWith(`blob:${ownOrigin}`) || url.startsWith('data:application/pdf')) return;
    pageDownloads.push({ url: url.slice(0, 48), mime: d.mime, byExtensionId: d.byExtensionId ?? null });
  });

  browser.runtime.onMessage.addListener((msg: any, _sender, sendResponse) => {
    if (msg?.target === 'offscreen') return false;
    handle(msg).then(sendResponse, (e) => sendResponse({ ok: false, error: String(e?.message || e) }));
    return true;
  });

  async function handle(msg: any) {
    if (msg.type === 'openPage') { await browser.tabs.create({ url: browser.runtime.getURL('/popup.html') }); return true; }
    if (msg.type === 'pageDownloads') { const r = pageDownloads; pageDownloads = []; return r; }
    if (msg.type !== 'save') return null;
    if (msg.route === 'fsa-sw') {
      const [sub, name] = splitPath(msg.filename);
      try { return await writePdf(sub, name, msg.base64); }
      catch (e: any) { return { ok: false, error: `${e?.name ?? ''} ${e?.message ?? e}` }; }
    }
    if (msg.route === 'fsa-offscreen') {
      await ensureOffscreen();
      return browser.runtime.sendMessage({ target: 'offscreen', type: 'write', filename: msg.filename, base64: msg.base64 });
    }
    const t0 = Date.now();
    let url: string;
    if (msg.route === 'data') {
      url = `data:application/pdf;base64,${msg.base64}`;
    } else {
      await ensureOffscreen();
      url = await browser.runtime.sendMessage({ target: 'offscreen', type: 'mint', base64: msg.base64 });
    }
    const tMint = Date.now() - t0;
    const id = await browser.downloads.download({ url, filename: msg.filename, conflictAction: 'uniquify', saveAs: false });
    const tStart = Date.now() - t0;
    const done = await waitDone(id);
    if (msg.route !== 'data') browser.runtime.sendMessage({ target: 'offscreen', type: 'revoke', url }).catch(() => {});
    return { ok: done.state === 'complete', id, state: done.state, error: done.error, ms: Date.now() - t0, tMint, tStart };
  }

  function splitPath(p: string): [string, string] {
    // "Coretax-PROTOTYPE/<stamp>/<name>" → sub "Coretax-PROTOTYPE/<stamp>" is flattened to its last part
    const parts = p.split('/');
    return [parts.slice(0, -1).join(' - '), parts[parts.length - 1]];
  }

  async function ensureOffscreen() {
    const ctx = await (browser.runtime as any).getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
    if (ctx.length) return;
    await (browser as any).offscreen.createDocument({ url: 'offscreen.html', reasons: ['BLOBS'], justification: 'Create blob URLs for PDFs before saving them' });
  }

  function waitDone(id: number): Promise<{ state: string; error?: string }> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => { browser.downloads.onChanged.removeListener(on); resolve({ state: 'timeout' }); }, 60000);
      const on = (delta: any) => {
        if (delta.id !== id || !delta.state) return;
        if (delta.state.current === 'complete' || delta.state.current === 'interrupted') {
          clearTimeout(timer); browser.downloads.onChanged.removeListener(on);
          resolve({ state: delta.state.current, error: delta.error?.current });
        }
      };
      browser.downloads.onChanged.addListener(on);
      browser.downloads.search({ id }).then(([d]) => {
        if (d && (d.state === 'complete' || d.state === 'interrupted')) {
          clearTimeout(timer); browser.downloads.onChanged.removeListener(on);
          resolve({ state: d.state, error: d.error });
        }
      });
    });
  }
});
