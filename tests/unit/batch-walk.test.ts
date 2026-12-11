// @vitest-environment happy-dom
// Spec §5 scope "Semua hasil filter": rewind to page 1, walk with next, track
// (page, row), TotalRecords for progress and the end check, and stop when the
// list changes under the Batch. The page is a fake paged Document List with a
// PrimeNG-like paginator; catcher and writer are fakes at their seams.

import { describe, it, expect } from 'vitest';
import { retryFailures, runBatch } from '@/utils/batchRunner';
import { initialView, reduceBatch, type BatchEvent, type BatchView } from '@/utils/batchState';
import { harness, type Harness, type Rows } from './pagedList';


async function walk(h: Harness, onEvent?: (e: BatchEvent) => void): Promise<BatchView> {
  await runBatch({ table: h.list.table, scope: 'all', signal: new AbortController().signal }, h.deps, (e) => {
    h.events.push(e);
    onEvent?.(e);
  });
  return h.events.reduce(reduceBatch, initialView());
}

const threePages: Rows[] = [[['a1.pdf'], ['a2.pdf']], [['b1.pdf'], [null]], [['c1.pdf', 'c2.pdf']]];

describe('runBatch over every filtered row', () => {
  it('rewinds from page 3 to page 1, saves every Document once, and ends on the last page', async () => {
    const h = harness(threePages, { startPage: 2 });
    const view = await walk(h);

    expect(h.writes.map((w) => w.name)).toEqual(['a1.pdf', 'a2.pdf', 'b1.pdf', 'c1.pdf', 'c2.pdf']);
    expect(h.list.clicks).toEqual(['prev', 'prev', 'next', 'next']);
    expect(h.list.page()).toBe(2);
    expect(view).toMatchObject({
      phase: 'finished',
      total: 5,
      processed: 5,
      page: 3,
      warning: '',
      counts: { saved: 5, failed: 0, noDocument: 1, duplicate: 0 },
    });
  });

  it('reports progress against TotalRecords from the start', async () => {
    const h = harness(threePages, { startPage: 0 });
    const totals: number[] = [];
    await walk(h, () => totals.push(h.events.reduce(reduceBatch, initialView()).total));
    expect(totals.filter((t) => t > 0).every((t) => t === 5)).toBe(true);
  });

  it('records the page with each failure', async () => {
    const h = harness([[['a.pdf']], [['bad.pdf']]]);
    h.deps.writer.write = async (req) => (req.name === 'bad.pdf' ? { ok: false, error: 'disk' } : { ok: true, name: req.name });
    const view = await walk(h);
    expect(view.failures).toEqual([{ page: 2, row: 1, document: 1, pdfButtons: 1, fileName: 'bad.pdf', reason: 'Gagal menyimpan: disk' }]);
  });

  it('pauses after five failures in a row before turning to the next page, and finishes on the last', async () => {
    const failing = [[['f1'], ['f2'], ['f3'], ['f4'], ['f5']], [['g1'], ['g2'], ['g3'], ['g4'], ['g5']]] as Rows[];
    const h = harness(failing);
    h.deps.catcher.awaitDocument = async () => ({ kind: 'document', ok: false, fileName: null, content: null, message: 'gagal' });
    let pauses = 0;
    h.deps.askToContinue = async () => {
      pauses++;
      expect(h.list.page()).toBe(0);
    };
    const view = await walk(h);
    expect(pauses).toBe(1);
    expect(view).toMatchObject({ phase: 'finished', counts: { failed: 10 } });
  });

  it('skips a FileName already saved on an earlier page', async () => {
    const h = harness([[['same.pdf']], [['same.pdf']]]);
    const view = await walk(h);
    expect(h.writes).toHaveLength(1);
    expect(view.counts).toMatchObject({ saved: 1, duplicate: 1 });
  });

  it('warns, without failing, when TotalRecords disagrees with the rows processed', async () => {
    const h = harness(threePages, { totalRecords: 7 });
    const view = await walk(h);
    expect(view.phase).toBe('finished');
    expect(view.processed).toBe(5);
    expect(view.warning).toBe('Coretax melaporkan 7 baris, tetapi 5 baris diproses.');
  });

  it('counts the rows it walked when no TotalRecords was seen', async () => {
    const h = harness([[['a.pdf'], ['b.pdf']]], { totalRecords: null });
    const view = await walk(h);
    expect(view).toMatchObject({ phase: 'finished', total: 2, processed: 2, warning: '' });
  });

  it('keeps going when the list reloads itself on the same page (e-Faktur)', async () => {
    const h = harness(threePages, { startPage: 1 });
    h.deps.writer.write = async (req) => {
      h.writes.push(req);
      h.list.load(); // the post-download reload: same filter, same page
      return { ok: true, name: req.name };
    };
    const view = await walk(h);
    expect(view.phase).toBe('finished');
    expect(h.writes).toHaveLength(5);
  });

  it('ignores another Document List on the same page', async () => {
    const h = harness(threePages);
    h.list.load({ source: '/api/other', query: 'other', first: 0, totalRecords: 99 });
    h.deps.writer.write = async (req) => {
      h.writes.push(req);
      h.list.load({ source: '/api/other', query: 'other', first: 0, totalRecords: 99 });
      return { ok: true, name: req.name };
    };
    const view = await walk(h);
    expect(view).toMatchObject({ phase: 'finished', total: 5, processed: 5, warning: '' });
  });

  describe('stops with a report when the list changes under the Batch', () => {
    const changed = 'Daftar berubah selama Batch (filter, urutan atau halaman diubah). File yang sudah tersimpan tetap ada.';

    it('a new filter or sort', async () => {
      const h = harness(threePages);
      h.deps.writer.write = async (req) => {
        h.writes.push(req);
        if (h.writes.length === 1) h.list.load({ query: 'other filter', first: 0 });
        return { ok: true, name: req.name };
      };
      const view = await walk(h);
      expect(view).toMatchObject({ phase: 'stopped', stopReason: changed });
      expect(h.writes).toHaveLength(1);
    });

    it('a page turned by the user', async () => {
      const h = harness(threePages);
      h.deps.writer.write = async (req) => {
        h.writes.push(req);
        if (h.writes.length === 1) h.list.load({ first: 2 });
        return { ok: true, name: req.name };
      };
      const view = await walk(h);
      expect(view).toMatchObject({ phase: 'stopped', stopReason: changed });
    });

    it('a different page address, as the tab left the Document List (spec §6)', async () => {
      const h = harness(threePages);
      h.deps.writer.write = async (req) => {
        h.writes.push(req);
        h.address = 'https://coretaxdjp.pajak.go.id/e-invoice-portal/id-ID/input-tax';
        return { ok: true, name: req.name };
      };
      const view = await walk(h);
      expect(view).toMatchObject({
        phase: 'stopped',
        stopReason: 'Halaman berpindah atau sesi Coretax berakhir. Silakan buka lagi daftarnya (login lagi bila perlu), lalu jalankan ulang.',
      });
      expect(h.writes).toHaveLength(1);
    });
  });
});

describe('"Coba lagi yang gagal"', () => {
  /** Saving fails once for each name in `flaky`, then works. */
  function flakyWrites(h: Harness, flaky: string[]) {
    const failed = new Set<string>();
    h.deps.writer.write = async (req) => {
      if (flaky.includes(req.name) && !failed.has(req.name)) {
        failed.add(req.name);
        return { ok: false, error: 'disk' };
      }
      h.writes.push(req);
      return { ok: true, name: req.name };
    };
  }

  const retry = async (h: Harness, previous: Parameters<typeof retryFailures>[0], scope: 'all' | 'page' = 'all') =>
    retryFailures(previous, { table: h.list.table, scope, signal: new AbortController().signal }, h.deps, (e) => h.events.push(e));

  it('fetches only the failed Documents again, page by page, into the same subfolder', async () => {
    const h = harness(threePages);
    flakyWrites(h, ['a2.pdf', 'c2.pdf']);
    const previous = await runAgainOutcome(h);
    expect(previous.failures.map((f) => [f.page, f.row, f.document])).toEqual([[1, 2, 1], [3, 1, 2]]);

    h.writes.length = 0;
    const result = await retry(h, previous);
    expect(h.writes.map((w) => w.name)).toEqual(['a2.pdf', 'c2.pdf']);
    expect(new Set(h.writes.map((w) => w.subfolder))).toEqual(new Set([previous.subfolder]));
    expect(result).toMatchObject({ end: 'finished', failures: [] });
    const view = h.events.reduce(reduceBatch, initialView());
    expect(view).toMatchObject({ phase: 'finished', counts: { saved: 5, failed: 0 }, failures: [] });
  });

  it('lists again the Documents that fail again', async () => {
    const h = harness([[['a.pdf'], ['b.pdf']]]);
    h.deps.writer.write = async (req) => (req.name === 'b.pdf' ? { ok: false, error: 'disk' } : (h.writes.push(req), { ok: true, name: req.name }));
    const previous = await runBatch({ table: h.list.table, scope: 'page', signal: new AbortController().signal }, h.deps, (e) => h.events.push(e));
    const result = await retry(h, previous, 'page');
    expect(result.failures).toEqual([{ page: 1, row: 2, document: 1, pdfButtons: 1, fileName: 'b.pdf', reason: 'Gagal menyimpan: disk' }]);
    expect(h.events.reduce(reduceBatch, initialView()).failures).toHaveLength(1);
  });

  it('stops when the filter changed since the Batch', async () => {
    const h = harness(threePages);
    flakyWrites(h, ['a1.pdf']);
    const previous = await runAgainOutcome(h);
    h.list.load({ query: 'other filter' });
    h.writes.length = 0;
    const result = await retry(h, previous);
    expect(result).toMatchObject({ end: 'stopped', cause: 'list-changed' });
    expect(h.writes).toEqual([]);
  });
});

/** Runs the whole Batch and returns its outcome. */
async function runAgainOutcome(h: Harness) {
  h.events.length = 0;
  return runBatch({ table: h.list.table, scope: 'all', signal: new AbortController().signal }, h.deps, (e) => h.events.push(e));
}
