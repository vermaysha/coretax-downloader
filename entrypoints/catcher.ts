// Main-world script injected by the content script (spec §2, §4).
// While armed (only during a Batch) it forwards Document responses and list
// totals with their filter, sort and paging, and holds back the page's own
// blob save. It remembers only the latest list's total and query in the page. Disarmed, the page behaves
// as Coretax made it. It reads response bodies only, never headers or tokens.
import { classifyResponse } from '@/utils/envelope';
import { CATCHER_TAG, isToCatcher, type FromCatcher, type ListMessage } from '@/utils/catcherProtocol';
import { listQuery } from '@/utils/listQuery';

export default defineUnlistedScript(() => {
  let armed = false;
  // The latest list response, kept in this page only and handed over on arming,
  // so a Batch started without a list request still knows TotalRecords (spec §5).
  let lastList: ListMessage | null = null;
  type Payload = FromCatcher extends infer M ? (M extends unknown ? Omit<M, 'tag' | 'from'> : never) : never;
  const post = (message: Payload) =>
    window.postMessage({ tag: CATCHER_TAG, from: 'page', ...message }, location.origin);

  window.addEventListener('message', (event) => {
    if (event.source !== window || !isToCatcher(event.data)) return;
    armed = event.data.on;
    post({ kind: 'armed', on: armed, id: event.data.id, last: armed ? lastList : null });
  });

  // Catch: read each XHR's JSON body when it ends.
  const XHR = XMLHttpRequest.prototype;
  const send = XHR.send;
  XHR.send = function (this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest['send']>) {
    const body = args[0];
    this.addEventListener('loadend', () => {
      const response = classifyResponse(readJson(this));
      if (response?.kind === 'list') {
        lastList = { totalRecords: response.totalRecords, ...listQuery(body) };
        if (armed) post({ kind: 'list', list: lastList });
      } else if (armed && response?.kind === 'document') post({ kind: 'document', response });
    });
    return send.apply(this, args);
  };

  // Hold back the page's save: Coretax dispatches a synthetic click on a blob: anchor.
  const isBlobAnchor = (target: unknown) => target instanceof HTMLAnchorElement && target.href.startsWith('blob:');
  const dispatchEvent = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function (this: EventTarget, event: Event) {
    if (armed && event.type === 'click' && isBlobAnchor(this)) return true;
    return dispatchEvent.call(this, event);
  };
  const anchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    if (armed && isBlobAnchor(this)) return;
    return anchorClick.call(this);
  };
  const open = window.open;
  window.open = function (this: Window, ...args: Parameters<Window['open']>) {
    if (armed && String(args[0] ?? '').startsWith('blob:')) return null;
    return open.apply(this, args);
  };

  if (import.meta.env.MODE === 'e2e') {
    document.documentElement.dataset.ctdCatcher = 'ready';
  }
});

function readJson(xhr: XMLHttpRequest): unknown {
  try {
    if (xhr.responseType === 'json') return xhr.response;
    if (xhr.responseType === '' || xhr.responseType === 'text') return JSON.parse(xhr.responseText);
  } catch {
    // Not JSON: not a Coretax envelope.
  }
  return null;
}
