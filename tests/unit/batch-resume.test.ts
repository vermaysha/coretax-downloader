// @vitest-environment happy-dom
// Spec §10 resume: a Batch cut short is recorded from its event stream; a
// resumed Batch rewinds, walks next to the recorded page, continues after the
// last finished row, writes into the same subfolder and carries the counts,
// failures and saved FileNames, so the final report covers the whole Batch.
import { describe, expect, it } from 'vitest';
import { recordFromView, type BatchRecord } from '@/utils/batchRecord';
import { runBatch, type BatchResume } from '@/utils/batchRunner';
import { initialView, reduceBatch, type BatchEvent, type BatchView } from '@/utils/batchState';
import { harness, type Harness, type Rows } from './pagedList';

const KEY = 'e-invoice-portal/output-tax#1';
const threePages: Rows[] = [[['a1.pdf'], ['a2.pdf']], [['b1.pdf'], [null]], [['c1.pdf', 'c2.pdf']]];

async function walk(h: Harness, options: { resume?: BatchResume; stopWhen?: (view: BatchView) => boolean } = {}): Promise<BatchView> {
  const abort = new AbortController();
  let view = initialView();
  await runBatch({ table: h.list.table, scope: 'all', signal: abort.signal, resume: options.resume }, h.deps, (e: BatchEvent) => {
    h.events.push(e);
    view = reduceBatch(view, e);
    if (options.stopWhen?.(view)) abort.abort();
  });
  return view;
}

const resumeOf = (record: BatchRecord): BatchResume => ({ progress: record.progress, subfolder: record.subfolder, guard: record.guard });

/** A Batch cut after the first row of page 2, recorded as the controller does. */
async function cutBatch(): Promise<{ record: BatchRecord; first: Harness }> {
  const first = harness(threePages);
  const view = await walk(first, { stopWhen: (v) => v.page === 2 && v.row === 1 });
  const record = recordFromView(KEY, view, 1_000);
  if (!record) throw new Error('no record');
  return { record, first };
}

describe('the record of a cut Batch', () => {
  it('holds the last finished (page, row), counts, saved FileNames, subfolder and guard', async () => {
    const { record } = await cutBatch();
    expect(record.progress).toEqual({
      page: 2,
      row: 1,
      processed: 3,
      counts: { saved: 3, failed: 0, noDocument: 0, duplicate: 0 },
      failures: [],
      nameFallbacks: [],
      savedFileNames: ['a1.pdf', 'a2.pdf', 'b1.pdf'],
    });
    expect(record).toMatchObject({ key: KEY, scope: 'all', total: 5, folder: 'Coretax', subfolder: 'Pajak Keluaran 2026-12-11 14.30', savedAt: 1_000 });
    expect(record.guard).toEqual({
      address: 'https://coretaxdjp.pajak.go.id/e-invoice-portal/id-ID/output-tax',
      ownSource: '/api/list',
      sources: [{ source: '/api/list', query: 'q', total: 5 }],
    });
  });

  it('is not made before the Batch started', () => {
    expect(recordFromView(KEY, initialView(), 1_000)).toBeNull();
  });
});

describe('resuming a Batch', () => {
  it('rewinds, walks to the recorded page, continues after the last finished row, and reports the whole Batch', async () => {
    const { record, first } = await cutBatch();
    // The tab was reloaded and the user went to page 3 before resuming.
    const h = harness(threePages, { startPage: 2 });
    const view = await walk(h, { resume: resumeOf(record) });

    expect(h.list.clicks).toEqual(['prev', 'prev', 'next', 'next']);
    expect(h.writes.map((w) => w.name)).toEqual(['c1.pdf', 'c2.pdf']);
    expect(new Set([...first.writes, ...h.writes].map((w) => w.subfolder))).toEqual(new Set([record.subfolder]));
    expect(view).toMatchObject({
      phase: 'finished',
      processed: 5,
      total: 5,
      page: 3,
      subfolder: record.subfolder,
      counts: { saved: 5, failed: 0, noDocument: 1, duplicate: 0 },
    });
    // No warning: the carried rows count towards TotalRecords.
    expect(view.warning).toBe('');
  });

  it('carries the failure list on', async () => {
    const { record } = await cutBatch();
    const failure = { page: 1, row: 2, document: 1, reason: 'waktu habis' };
    record.progress.failures = [failure];
    record.progress.counts = { ...record.progress.counts, failed: 1 };
    const view = await walk(harness(threePages), { resume: resumeOf(record) });
    expect(view.failures).toEqual([failure]);
    expect(view.counts.failed).toBe(1);
  });

  it('fetches the Document in flight at the cut again; the duplicate rule skips one already written', async () => {
    const { record } = await cutBatch();
    // Cut while b1 was being written: its row was not finished, but its FileName was saved.
    record.progress.row = 0;
    record.progress.processed = 2;
    const h = harness(threePages);
    const view = await walk(h, { resume: resumeOf(record) });
    expect(h.writes.map((w) => w.name)).toEqual(['c1.pdf', 'c2.pdf']);
    expect(view.counts).toEqual({ saved: 5, failed: 0, noDocument: 1, duplicate: 1 });
    expect(view.processed).toBe(5);
  });

  it('stops as "list changed" when the recorded page is no longer there', async () => {
    const { record } = await cutBatch();
    const view = await walk(harness([threePages[0]!]), { resume: resumeOf(record) });
    expect(view).toMatchObject({ phase: 'stopped', stopCause: 'list-changed' });
  });

  it('stops as "list changed" when the filter differs from the recorded one', async () => {
    const { record } = await cutBatch();
    record.guard.sources[0]!.query = 'other';
    const view = await walk(harness(threePages), { resume: resumeOf(record) });
    expect(view).toMatchObject({ phase: 'stopped', stopCause: 'list-changed' });
  });
});
