// Main-world script injected by the content script (spec §2, §4).
// While armed (only during a Batch) it forwards Document responses and list
// totals with their filter, sort and paging, and holds back the page's own
// blob save. It remembers only the latest list's total and query in the page.
// Armed, it also judges the answer to the clicked PDF button's request and to
// list requests: HTTP 401/403 or a non-JSON answer is an expired session, JSON
// that is not the envelope an unrecognised shape (field names only), spec §4, §6.
// Disarmed, the page behaves as Coretax made it. It reads response bodies and
// status codes only, never headers or tokens.
import { classifyResponse, judgeAnswer, type AnswerBody } from '@/utils/envelope';
import { isPdfButton } from '@/utils/documentList';
import { CATCHER_TAG, isToCatcher, type FromCatcher, type ListMessage } from '@/utils/catcherProtocol';
import { listQuery } from '@/utils/listQuery';

export default defineUnlistedScript(() => {
  let armed = false;
  // The latest response of each list, kept in this page only and handed over on
  // arming, so a Batch started without a list request still knows TotalRecords (spec §5).
  const lastLists = new Map<string, ListMessage>();
  type Payload = FromCatcher extends infer M ? (M extends unknown ? Omit<M, 'tag' | 'from'> : never) : never;
  const post = (message: Payload) =>
    window.postMessage({ tag: CATCHER_TAG, from: 'page', ...message }, location.origin);

  window.addEventListener('message', (event) => {
    if (event.source !== window || !isToCatcher(event.data)) return;
    if (event.data.kind === 'peek') return post({ kind: 'lists', id: event.data.id, last: [...lastLists.values()] });
    armed = event.data.on;
    post({ kind: 'armed', on: armed, id: event.data.id, last: armed ? [...lastLists.values()] : [] });
  });

  // The next request sent after a click on a PDF button is that Document's request.
  let clickedDocument = false;
  document.addEventListener(
    'click',
    (event) => {
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      if (armed && button && isPdfButton(button)) clickedDocument = true;
    },
    true,
  );

  // Catch: read each XHR's JSON body when it ends.
  const XHR = XMLHttpRequest.prototype;
  const send = XHR.send;
  XHR.send = function (this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest['send']>) {
    const body = args[0];
    const isDocument = armed && clickedDocument;
    if (isDocument) clickedDocument = false;
    this.addEventListener('loadend', () => {
      const read = readBody(this);
      if (read === 'unreadable') return; // binary bodies: not Coretax's JSON API
      const response = 'json' in read ? classifyResponse(read.json) : null;
      if (response?.kind === 'list') {
        const list: ListMessage = { source: pathOf(this.responseURL), totalRecords: response.totalRecords, ...listQuery(body) };
        lastLists.set(list.source, list);
        if (armed) post({ kind: 'list', list });
        return;
      }
      if (!armed) return;
      const role = isDocument ? 'document' : lastLists.has(pathOf(this.responseURL)) ? 'list' : null;
      if (!role) {
        if (response?.kind === 'document') post({ kind: 'document', response });
        return;
      }
      const answer = judgeAnswer(this.status, read, role);
      if (answer?.kind === 'document') post({ kind: 'document', response: answer });
      else if (answer) post({ kind: 'problem', problem: answer });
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

function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return '';
  }
}

function readBody(xhr: XMLHttpRequest): AnswerBody | 'unreadable' {
  if (xhr.responseType === 'json') return xhr.response === null ? { notJson: true } : { json: xhr.response };
  if (xhr.responseType !== '' && xhr.responseType !== 'text') return 'unreadable';
  try {
    return { json: JSON.parse(xhr.responseText) };
  } catch {
    return { notJson: true }; // e.g. a login page
  }
}
