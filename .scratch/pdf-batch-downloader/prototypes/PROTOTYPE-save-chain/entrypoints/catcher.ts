// PROTOTYPE, throwaway. Runs in the page's main world.
// While armed: forwards file-download envelopes and list totals to the content script,
// and holds back the page's own blob save, reporting which hook caught it.
export default defineUnlistedScript(() => {
  const TAG = 'ctd-proto';
  let armed = false;
  const post = (m: Record<string, unknown>) => window.postMessage({ tag: TAG, from: 'page', ...m }, location.origin);

  window.addEventListener('message', (e) => {
    if (e.source === window && e.data?.tag === TAG && e.data.from === 'ext' && e.data.kind === 'arm') armed = !!e.data.on;
  });

  const X = XMLHttpRequest.prototype;
  const send = X.send;
  X.send = function (this: XMLHttpRequest, ...args: any[]) {
    this.addEventListener('loadend', () => {
      if (!armed) return;
      let j: any;
      try {
        j = this.responseType === 'json' ? this.response : this.responseType === '' || this.responseType === 'text' ? JSON.parse(this.responseText) : null;
      } catch { return; }
      if (!j || typeof j !== 'object') return;
      if (j.IsDownloadFile === true) {
        post({ kind: 'doc', ok: j.IsSuccessful === true && typeof j.Content === 'string' && j.Content.length > 0, fileName: j.FileName, contentType: j.ContentType, content: j.Content, message: j.Message });
      } else if (j.Payload && typeof j.Payload.TotalRecords === 'number') {
        post({ kind: 'list', total: j.Payload.TotalRecords });
      }
    });
    return send.apply(this, args as any);
  };

  const isBlobAnchor = (a: unknown) => a instanceof HTMLAnchorElement && a.href.startsWith('blob:');
  const aclick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    if (armed && isBlobAnchor(this)) { post({ kind: 'held', via: 'a.click' }); return; }
    return aclick.apply(this);
  };
  const dispatch = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function (this: EventTarget, ev: Event) {
    if (armed && ev.type === 'click' && isBlobAnchor(this)) { post({ kind: 'held', via: 'dispatchEvent' }); return true; }
    return dispatch.call(this, ev);
  };
  const wopen = window.open;
  window.open = function (...a: any[]) {
    if (armed && String(a[0]).startsWith('blob:')) { post({ kind: 'held', via: 'window.open' }); return null; }
    return wopen.apply(window, a as any);
  } as typeof window.open;

  post({ kind: 'ready' });
});
