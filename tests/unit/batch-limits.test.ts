// @vitest-environment happy-dom
// Spec §6: the Document limit (30 s), the page limit (60 s), five failures in a
// row pausing the Batch, and the stops on an expired session or an
// unrecognised response (§4 point 4). Fake timers drive the limits; catcher and
// writer are fakes at their seams.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runBatch, type BatchDeps, type CatcherProblem } from '@/utils/batchRunner';
import { initialView, reduceBatch, type BatchEvent, type BatchView } from '@/utils/batchState';
import type { DocumentResponse } from '@/utils/envelope';
import { DEFAULT_SUBFOLDER_FORMAT, originalName } from '@/utils/naming';
import { settle } from '@/utils/settle';
import { createCatcherPort } from '@/entrypoints/content/catcherPort';

/** What the page answers to a click on a PDF button. */
type Answer = DocumentResponse | 'silent' | CatcherProblem;

const ok = (file: string): DocumentResponse => ({ kind: 'document', ok: true, fileName: file, content: btoa(file), message: null });
const serverError = (message: string): DocumentResponse => ({ kind: 'document', ok: false, fileName: null, content: null, message });
const empty: DocumentResponse = { kind: 'document', ok: false, fileName: 'x.pdf', content: null, message: null };

function table(files: string[]): HTMLTableElement {
  document.body.innerHTML = '';
  const t = document.createElement('table');
  t.innerHTML = `<thead><tr><th>AKSI</th><th>Nomor</th><th>Tanggal</th></tr></thead><tbody>${files
    .map((f) => `<tr><td><button data-file="${f}"><i class="pi pi-file-pdf"></i></button></td><td>${f}</td><td>-</td></tr>`)
    .join('')}</tbody>`;
  document.body.append(t);
  return t;
}

interface Harness {
  deps: BatchDeps;
  events: BatchEvent[];
  writes: string[];
  /** Resolves the pending "Lanjutkan". */
  proceed(): void;
  pauses: number;
}

function harness(answer: (file: string) => Answer = ok): Harness {
  let waiting: ((d: DocumentResponse | null) => void) | null = null;
  let problem: ((p: CatcherProblem) => void) | null = null;
  const problemSeen = new Promise<CatcherProblem>((resolve) => (problem = resolve));
  let proceed = () => {};
  const h: Harness = { events: [], writes: [], pauses: 0, proceed: () => proceed(), deps: undefined! };

  document.addEventListener('click', (e) => {
    const file = (e.target as Element).closest('button[data-file]')?.getAttribute('data-file');
    if (!file) return;
    const a = answer(file);
    if (a === 'silent') return;
    queueMicrotask(() => (a.kind === 'document' ? waiting?.(a) : problem?.(a)));
  });

  h.deps = {
    catcher: {
      arm: async () => {},
      peekLists: async () => [],
      disarm: async () => {},
      awaitDocument: (timeoutMs) =>
        new Promise((resolve) => {
          const timer = setTimeout(() => resolve(null), timeoutMs);
          waiting = (d) => (clearTimeout(timer), resolve(d));
        }),
      takeLists: () => [],
      problem: () => problemSeen,
    },
    writer: {
      access: async () => ({ state: 'granted', folder: 'Coretax' }),
      write: async (req) => (h.writes.push(req.name), { ok: true, name: req.name }),
    },
    naming: originalName,
    subfolderFormat: DEFAULT_SUBFOLDER_FORMAT,
    settle: async () => {},
    wait: async () => {},
    openFolderPage: () => {},
    pageTitle: () => 'Pajak Keluaran',
    now: () => new Date(2026, 11, 11, 14, 30),
    address: () => 'https://coretaxdjp.pajak.go.id/e-invoice-portal/id-ID/output-tax?x=1',
    askToContinue: () => {
      h.pauses++;
      return new Promise<void>((resolve) => (proceed = resolve));
    },
  };
  return h;
}

function start(h: Harness, t: HTMLTableElement, signal = new AbortController().signal) {
  return runBatch({ table: t, scope: 'page', signal }, h.deps, (e) => h.events.push(e));
}

const view = (h: Harness): BatchView => h.events.reduce(reduceBatch, initialView());

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the Document limit', () => {
  it('fails a Document with no answer after 30 s with "waktu habis", then moves on', async () => {
    const h = harness((f) => (f === 'slow.pdf' ? 'silent' : ok(f)));
    const done = start(h, table(['slow.pdf', 'b.pdf']));

    await vi.advanceTimersByTimeAsync(29_999);
    expect(h.writes).toEqual([]);
    expect(view(h).counts.failed).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(h.writes).toEqual(['b.pdf']);
    expect(view(h)).toMatchObject({ phase: 'finished', failures: [{ page: 1, row: 1, document: 1, pdfButtons: 1, reason: 'waktu habis' }] });
  });

  it('is the limit the content script waits for a Document response', async () => {
    const port = createCatcherPort();
    let answer: unknown = 'pending';
    void port.awaitDocument(30_000).then((r) => (answer = r));
    await vi.advanceTimersByTimeAsync(29_999);
    expect(answer).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toBeNull();
  });
});

describe('the page limit', () => {
  it('stops waiting for a list that never settles after 60 s', async () => {
    document.body.innerHTML = '<div class="p-datatable"><div class="p-datatable-loading-overlay"></div><table></table></div>';
    const t = document.querySelector('table')!;
    let error: unknown = null;
    void settle(t).catch((e) => (error = e));
    await vi.advanceTimersByTimeAsync(59_900);
    expect(error).toBeNull();
    await vi.advanceTimersByTimeAsync(300);
    expect((error as Error).message).toBe('Halaman tidak selesai dimuat');
  });

  it('stops the Batch with "Halaman tidak selesai dimuat"', async () => {
    const h = harness();
    h.deps.settle = () => settle(document.querySelector('table')!);
    const t = table(['a.pdf']);
    t.insertAdjacentHTML('beforebegin', '<div class="p-datatable-loading-overlay"></div>');
    const done = start(h, t);
    await vi.advanceTimersByTimeAsync(61_000);
    const outcome = await done;
    expect(view(h)).toMatchObject({ phase: 'stopped', stopReason: 'Halaman tidak selesai dimuat' });
    expect(outcome).toMatchObject({ end: 'stopped', cause: 'page-timeout' });
  });
});

describe('five failures in a row', () => {
  const files = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'].map((f) => `${f}.pdf`);

  it('pause the Batch with the last server message until "Lanjutkan"', async () => {
    const h = harness((f) => (f === 'f5.pdf' ? empty : f === 'f4.pdf' ? 'silent' : f === 'f6.pdf' ? ok(f) : serverError(`gagal ${f}`)));
    const done = start(h, table(files));
    await vi.advanceTimersByTimeAsync(31_000);

    expect(h.pauses).toBe(1);
    expect(view(h)).toMatchObject({ phase: 'paused', pauseMessage: '5 dokumen terakhir gagal: Coretax tidak mengirim dokumen' });
    expect(h.writes).toEqual([]);

    h.proceed();
    await done;
    expect(h.writes).toEqual(['f6.pdf']);
    expect(view(h)).toMatchObject({ phase: 'finished', counts: { saved: 1, failed: 5 } });
  });

  it('is reset by a success', async () => {
    const h = harness((f) => (f === 'f3.pdf' ? ok(f) : serverError('gagal')));
    const done = start(h, table([...files, 'f7.pdf']));
    await vi.runAllTimersAsync();
    await done;
    // f1 f2 fail, f3 saves, f4..f7 are only four in a row.
    expect(h.pauses).toBe(0);
    expect(view(h)).toMatchObject({ phase: 'finished', counts: { saved: 1, failed: 6 } });
  });

  it('finish the Batch instead of pausing when the fifth is the last Document', async () => {
    const h = harness(() => serverError('gagal'));
    const outcome = await start(h, table(files.slice(0, 5)));
    expect(h.pauses).toBe(0);
    expect(outcome.end).toBe('finished');
    expect(view(h)).toMatchObject({ phase: 'finished', counts: { failed: 5 } });
  });

  it('counts again from zero after "Lanjutkan"', async () => {
    const h = harness(() => serverError('gagal'));
    const done = start(h, table([...files, 'f7.pdf', 'f8.pdf', 'f9.pdf', 'f10.pdf', 'f11.pdf']));
    await vi.advanceTimersByTimeAsync(10);
    expect(h.pauses).toBe(1);
    h.proceed();
    await vi.advanceTimersByTimeAsync(10);
    expect(h.pauses).toBe(2);
    expect(view(h).counts.failed).toBe(10);
    h.proceed();
    await vi.advanceTimersByTimeAsync(10);
    await done;
  });

  it('stop on "Hentikan" while paused', async () => {
    const h = harness(() => serverError('gagal'));
    const controller = new AbortController();
    const done = start(h, table(files), controller.signal);
    await vi.advanceTimersByTimeAsync(10);
    expect(view(h).phase).toBe('paused');
    controller.abort();
    const outcome = await done;
    expect(view(h).phase).toBe('stopped');
    expect(outcome).toMatchObject({ end: 'stopped', cause: 'user' });
    expect(outcome.failures).toHaveLength(5);
  });

  it('do not count a write that failed', async () => {
    const h = harness();
    h.deps.writer.write = async () => ({ ok: false, error: 'disk' });
    const done = start(h, table(files));
    await vi.runAllTimersAsync();
    await done;
    expect(h.pauses).toBe(0);
  });
});

describe('an expired session', () => {
  const session = 'Sesi Coretax berakhir. Silakan login lagi, lalu jalankan ulang.';
  const addressChanged =
    'Halaman berpindah atau sesi Coretax berakhir. Silakan buka lagi daftarnya (login lagi bila perlu), lalu jalankan ulang.';

  it('stops the Batch, keeping what was saved', async () => {
    const h = harness((f) => (f === 'b.pdf' ? { kind: 'session', detail: 'HTTP 401' } : ok(f)));
    const outcome = await start(h, table(['a.pdf', 'b.pdf', 'c.pdf']));
    expect(h.writes).toEqual(['a.pdf']);
    expect(view(h)).toMatchObject({ phase: 'stopped', stopReason: session, counts: { saved: 1 } });
    expect(outcome).toMatchObject({ end: 'stopped', cause: 'session', reason: session });
  });

  it('stops when the tab leaves the Document List page', async () => {
    const h = harness();
    let address = 'https://coretaxdjp.pajak.go.id/a';
    h.deps.address = () => address;
    h.deps.writer.write = async (req) => ((address = 'https://coretaxdjp.pajak.go.id/login'), { ok: true, name: req.name });
    const outcome = await start(h, table(['a.pdf', 'b.pdf']));
    expect(outcome).toMatchObject({ end: 'stopped', cause: 'session', reason: addressChanged });
  });
});

describe('an unrecognised response', () => {
  it('stops loudly with the field names, the page path and the column count, never values', async () => {
    const h = harness((f) => (f === 'b.pdf' ? { kind: 'unrecognised', fields: ['data', 'result'] } : ok(f)));
    const outcome = await start(h, table(['a.pdf', 'b.pdf']));
    expect(view(h)).toMatchObject({
      phase: 'stopped',
      stopReason: 'Coretax berubah; extension perlu diperbarui',
      report: { path: '/e-invoice-portal/id-ID/output-tax', fields: ['data', 'result'], columns: 3 },
    });
    expect(outcome).toMatchObject({ end: 'stopped', cause: 'unrecognised' });
  });
});

describe('the content script side of the catcher', () => {
  const fromCatcher = (message: object) =>
    window.dispatchEvent(new MessageEvent('message', { source: window, data: { tag: 'ctd-catcher', from: 'page', ...message } }));

  it('hands over the first problem the catcher reports, until the next arm', async () => {
    vi.useRealTimers();
    const port = createCatcherPort();
    let seen: unknown = null;
    void port.problem().then((p) => (seen = p));
    fromCatcher({ kind: 'problem', problem: { kind: 'session', detail: 'HTTP 401' } });
    fromCatcher({ kind: 'problem', problem: { kind: 'unrecognised', fields: [] } });
    await Promise.resolve();
    expect(seen).toEqual({ kind: 'session', detail: 'HTTP 401' });
    expect(await port.problem()).toEqual({ kind: 'session', detail: 'HTTP 401' });

    const arming = port.arm();
    fromCatcher({ kind: 'armed', on: true, id: 1, last: [] });
    await arming;
    let after: unknown = 'pending';
    void port.problem().then((p) => (after = p));
    await new Promise((r) => setTimeout(r, 0));
    expect(after).toBe('pending');
  });
});
