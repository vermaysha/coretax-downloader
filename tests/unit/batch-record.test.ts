// Spec §10: a Batch record per Document List in storage.local, the guard that
// decides whether it can be resumed, and its 7-day expiry. browser.storage is
// WXT's in-memory fake (a platform boundary).
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  deleteBatchRecord,
  loadBatchRecord,
  RECORD_MAX_AGE_MS,
  recordAfterRetry,
  resumeOffer,
  saveBatchRecord,
  sweepExpiredRecords,
  type BatchRecord,
} from '@/utils/batchRecord';
import { resetSettings } from '@/utils/settings';
import { initialView, reduceBatch, type BatchEvent } from '@/utils/batchState';
import type { ListSeen } from '@/utils/batchRunner';

const KEY = 'e-invoice-portal/output-tax#1';
const ADDRESS = 'https://coretaxdjp.pajak.go.id/e-invoice-portal/id-ID/output-tax';
const QUERY = '[["Filters",[]],["Rows",10]]';
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 11, 7, 30);

function record(overrides: Partial<BatchRecord> = {}): BatchRecord {
  return {
    key: KEY,
    scope: 'all',
    guard: { address: ADDRESS, ownSource: '/api/list', sources: [{ source: '/api/list', query: QUERY, total: 37 }] },
    progress: {
      page: 2,
      row: 2,
      processed: 12,
      counts: { saved: 11, failed: 1, noDocument: 0, duplicate: 0 },
      failures: [{ page: 1, row: 4, document: 1, reason: 'waktu habis' }],
      nameFallbacks: [],
      savedFileNames: ['a.pdf'],
    },
    total: 37,
    folder: 'Picked',
    subfolder: 'Pajak Keluaran 2026-12-11 14.30',
    savedAt: T0,
    ...overrides,
  };
}

const seen = (overrides: Partial<ListSeen> = {}): ListSeen => ({ source: '/api/list', totalRecords: 37, query: QUERY, first: 0, ...overrides });

beforeEach(() => fakeBrowser.reset());

describe('resume guard', () => {
  it('offers "Lanjutkan Batch sebelumnya (X dari Y)" when address, filter/sort/Rows and TotalRecords match', () => {
    const offer = resumeOffer(record(), { address: ADDRESS, lists: [seen()] }, T0 + DAY);
    expect(offer).toMatchObject({ state: 'resumable', label: 'Lanjutkan Batch sebelumnya (12 dari 37)' });
  });

  it('ignores the first row requested: the list may show any page', () => {
    expect(resumeOffer(record(), { address: ADDRESS, lists: [seen({ first: 20 })] }, T0).state).toBe('resumable');
  });

  it('blocks resume when the filter, sort or page size differs, with the reason', () => {
    const offer = resumeOffer(record(), { address: ADDRESS, lists: [seen({ query: '[["Filters",[{"x":1}]],["Rows",10]]' })] }, T0);
    expect(offer).toMatchObject({ state: 'blocked', reason: 'Filter atau jumlah data berbeda dari Batch sebelumnya' });
  });

  it('blocks resume when TotalRecords differs (a new invoice arrived)', () => {
    const offer = resumeOffer(record(), { address: ADDRESS, lists: [seen({ totalRecords: 38 })] }, T0);
    expect(offer).toMatchObject({ state: 'blocked', reason: 'Filter atau jumlah data berbeda dari Batch sebelumnya' });
  });

  it('blocks resume when the list has not answered yet', () => {
    expect(resumeOffer(record(), { address: ADDRESS, lists: [] }, T0).state).toBe('blocked');
  });

  it('blocks resume when the page address differs', () => {
    const offer = resumeOffer(record(), { address: 'https://coretaxdjp.pajak.go.id/e-invoice-portal/en-US/output-tax', lists: [seen()] }, T0);
    expect(offer).toMatchObject({ state: 'blocked', reason: 'Alamat halaman berbeda dari Batch sebelumnya' });
  });

  it('compares only the Batch\'s own list when the page has several', () => {
    const r = record({
      guard: {
        address: ADDRESS,
        ownSource: '/api/list',
        sources: [
          { source: '/api/list', query: QUERY, total: 37 },
          { source: '/api/other', query: 'x', total: 3 },
        ],
      },
    });
    const lists = [seen(), seen({ source: '/api/other', query: 'y', totalRecords: 9 })];
    expect(resumeOffer(r, { address: ADDRESS, lists }, T0).state).toBe('resumable');
  });

  it('offers nothing without a record or after 7 days', () => {
    expect(resumeOffer(null, { address: ADDRESS, lists: [seen()] }, T0)).toEqual({ state: 'none' });
    expect(resumeOffer(record(), { address: ADDRESS, lists: [seen()] }, T0 + RECORD_MAX_AGE_MS + 1)).toEqual({ state: 'none' });
    expect(resumeOffer(record(), { address: ADDRESS, lists: [seen()] }, T0 + RECORD_MAX_AGE_MS - 1).state).toBe('resumable');
  });
});

describe('Batch record storage', () => {
  it('keeps one record per Document List under batch:<key> in storage.local, with v: 1', async () => {
    await saveBatchRecord(record());
    const raw = (await browser.storage.local.get(`batch:${KEY}`))[`batch:${KEY}`] as { v: number };
    expect(raw.v).toBe(1);
    expect(await loadBatchRecord(KEY, T0)).toEqual(record());
    expect(await loadBatchRecord('e-invoice-portal/output-tax#2', T0)).toBeNull();

    await saveBatchRecord(record({ progress: { ...record().progress, row: 3, processed: 13 } }));
    expect((await loadBatchRecord(KEY, T0))?.progress.processed).toBe(13);
  });

  it('is deleted on request', async () => {
    await saveBatchRecord(record());
    await deleteBatchRecord(KEY);
    expect(await loadBatchRecord(KEY, T0)).toBeNull();
  });

  it('is deleted when read after 7 days', async () => {
    await saveBatchRecord(record());
    expect(await loadBatchRecord(KEY, T0 + RECORD_MAX_AGE_MS + 1)).toBeNull();
    expect(await browser.storage.local.get(`batch:${KEY}`)).toEqual({});
  });

  it('is swept with every other record older than 7 days, leaving fresh records and other keys', async () => {
    const other = 'e-invoice-portal/output-tax#2';
    await saveBatchRecord(record());
    await saveBatchRecord(record({ key: other, savedAt: T0 + 3 * DAY }));
    await browser.storage.local.set({ unrelated: 1 });
    await sweepExpiredRecords(T0 + RECORD_MAX_AGE_MS + 1);
    const left = await browser.storage.local.get(null);
    expect(Object.keys(left).sort()).toEqual([`batch:${other}`, 'unrelated']);
  });

  it('ignores a record of another version', async () => {
    await browser.storage.local.set({ [`batch:${KEY}`]: { ...record(), v: 2 } });
    expect(await loadBatchRecord(KEY, T0)).toBeNull();
  });

  it('is cleared by "Kembalikan semua setelan ke bawaan"', async () => {
    await saveBatchRecord(record());
    await resetSettings();
    expect(await loadBatchRecord(KEY, T0)).toBeNull();
  });
});

describe('"Coba lagi yang gagal" on a recorded Batch', () => {
  it('takes counts, failures and saved FileNames from the retry, keeping where the Batch stopped', () => {
    // The ended Batch's view, as the card shows it when the retry starts.
    const ended = record();
    const before = reduceBatch(initialView(), {
      type: 'started',
      scope: 'all',
      total: 37,
      page: 2,
      folder: 'Picked',
      subfolder: ended.subfolder,
      carried: ended.progress,
    });
    const retried = (
      [
        { type: 'retrying', count: 1 },
        { type: 'page', page: 1 },
        { type: 'saved', row: 4, document: 1, name: 'd.pdf', fileName: 'd.pdf' },
        { type: 'finished' },
      ] as BatchEvent[]
    ).reduce(reduceBatch, before);

    const updated = recordAfterRetry(ended, retried, T0 + DAY);
    expect(updated.progress).toEqual({
      ...ended.progress,
      counts: { saved: 12, failed: 0, noDocument: 0, duplicate: 0 },
      failures: [],
      savedFileNames: ['a.pdf', 'd.pdf'],
    });
    expect(updated.savedAt).toBe(T0 + DAY);
    expect(updated.guard).toEqual(ended.guard);
  });
});
