// The content script's side of the catcher protocol: arm/disarm with an
// acknowledgement, wait for the next Document response, and hand over the
// first problem (expired session, unrecognised shape) seen since arming.
import type { CatcherPort, ListSeen } from '@/utils/batchRunner';
import { CATCHER_TAG, isFromCatcher, type ToCatcher } from '@/utils/catcherProtocol';
import type { CatcherProblem, DocumentResponse } from '@/utils/envelope';

const ACK_LIMIT_MS = 2_000;

export function createCatcherPort(): CatcherPort {
  let nextId = 1;
  const acks = new Map<number, (last: ListSeen[]) => void>();
  let waiter: ((response: DocumentResponse | null) => void) | null = null;
  let lists: ListSeen[] = [];
  let problem: CatcherProblem | null = null;
  let problemWaiters: ((p: CatcherProblem) => void)[] = [];

  window.addEventListener('message', (event) => {
    if (event.source !== window || !isFromCatcher(event.data)) return;
    const message = event.data;
    if (message.kind === 'armed' || message.kind === 'lists') acks.get(message.id)?.(message.last);
    else if (message.kind === 'document') waiter?.(message.response);
    else if (message.kind === 'list') lists.push(message.list);
    else if (message.kind === 'problem' && !problem) {
      problem = message.problem;
      for (const resolve of problemWaiters.splice(0)) resolve(message.problem);
    }
  });

  function setArmed(on: boolean): Promise<void> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        acks.delete(id);
        reject(new Error('Extension tidak terhubung ke halaman; muat ulang halaman lalu coba lagi.'));
      }, ACK_LIMIT_MS);
      acks.set(id, (last) => {
        clearTimeout(timer);
        acks.delete(id);
        // A Batch starts from the list showing when it was armed, and with no problem.
        lists = on ? [...last] : [];
        problem = null;
        problemWaiters = [];
        resolve();
      });
      window.postMessage({ tag: CATCHER_TAG, from: 'ext', kind: 'arm', on, id } satisfies ToCatcher, location.origin);
    });
  }

  function peekLists(): Promise<ListSeen[]> {
    const id = nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        acks.delete(id);
        resolve([]);
      }, ACK_LIMIT_MS);
      acks.set(id, (last) => {
        clearTimeout(timer);
        acks.delete(id);
        resolve(last);
      });
      window.postMessage({ tag: CATCHER_TAG, from: 'ext', kind: 'peek', id } satisfies ToCatcher, location.origin);
    });
  }

  return {
    peekLists,
    arm: () => setArmed(true),
    // Disarming must never throw out of a Batch's cleanup.
    disarm: () => setArmed(false).catch(() => {}),
    awaitDocument(timeoutMs) {
      return new Promise((resolve) => {
        const timer = setTimeout(() => finish(null), timeoutMs);
        function finish(response: DocumentResponse | null) {
          clearTimeout(timer);
          waiter = null;
          resolve(response);
        }
        waiter = finish;
      });
    },
    takeLists: () => lists.splice(0),
    problem: () => (problem ? Promise.resolve(problem) : new Promise((resolve) => problemWaiters.push(resolve))),
  };
}
