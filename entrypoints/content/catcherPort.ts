// The content script's side of the catcher protocol: arm/disarm with an
// acknowledgement, and wait for the next Document response.
import type { CatcherPort } from '@/utils/batchRunner';
import { CATCHER_TAG, isFromCatcher, type ToCatcher } from '@/utils/catcherProtocol';
import type { DocumentResponse } from '@/utils/envelope';

const ACK_LIMIT_MS = 2_000;

export interface ContentCatcherPort extends CatcherPort {
  /** Latest `TotalRecords` seen while armed (ticket 21 uses it for progress). */
  lastTotalRecords(): number | null;
}

export function createCatcherPort(): ContentCatcherPort {
  let nextId = 1;
  const acks = new Map<number, () => void>();
  let waiter: ((response: DocumentResponse | null) => void) | null = null;
  let totalRecords: number | null = null;

  window.addEventListener('message', (event) => {
    if (event.source !== window || !isFromCatcher(event.data)) return;
    const message = event.data;
    if (message.kind === 'armed') acks.get(message.id)?.();
    else if (message.kind === 'document') waiter?.(message.response);
    else if (message.kind === 'list') totalRecords = message.totalRecords;
  });

  function setArmed(on: boolean): Promise<void> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        acks.delete(id);
        reject(new Error('Extension tidak terhubung ke halaman; muat ulang halaman lalu coba lagi.'));
      }, ACK_LIMIT_MS);
      acks.set(id, () => {
        clearTimeout(timer);
        acks.delete(id);
        resolve();
      });
      window.postMessage({ tag: CATCHER_TAG, from: 'ext', kind: 'arm', on, id } satisfies ToCatcher, location.origin);
    });
  }

  return {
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
    lastTotalRecords: () => totalRecords,
  };
}
