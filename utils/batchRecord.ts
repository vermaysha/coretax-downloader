// Batch records (spec §10): one per Document List in storage.local under
// `batch:<listKey>`, so an interrupted Batch can be resumed. Written after
// each Document, deleted when the Batch finishes, on "Mulai baru", or after
// 7 days (checked on read, and swept on install and browser start).
// `resumeOffer` is the guard: same address, same filter/sort/Rows and same
// TotalRecords, or only "Mulai baru".

import type { BatchScope } from './batch';
import type { ListSeen } from './listWatch';
import type { BatchProgress, BatchView, ListGuard } from './batchState';
import { BATCH_RECORD_PREFIX } from './settings';

export const RECORD_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const VERSION = 1;

export interface BatchRecord {
  /** Document List key (spec §9). */
  key: string;
  scope: BatchScope;
  guard: ListGuard;
  progress: BatchProgress;
  /** Rows in scope, for "X dari Y". */
  total: number;
  folder: string;
  subfolder: string;
  /** When the record was last written (ms since epoch). */
  savedAt: number;
}

export type ResumeOffer =
  | { state: 'none' }
  | { state: 'resumable'; record: BatchRecord; label: string }
  | { state: 'blocked'; record: BatchRecord; reason: string };

/** The list as the page shows it now. */
export interface CurrentList {
  address: string;
  /** The latest response of each list source. */
  lists: ListSeen[];
}

export const LIST_DIFFERS = 'Filter atau jumlah data berbeda dari Batch sebelumnya';
export const ADDRESS_DIFFERS = 'Alamat halaman berbeda dari Batch sebelumnya';

export function isExpired(record: BatchRecord, now: number): boolean {
  return now - record.savedAt > RECORD_MAX_AGE_MS;
}

/** Spec §10 guard: what the Batch button offers for this record and list. */
export function resumeOffer(record: BatchRecord | null, current: CurrentList, now: number): ResumeOffer {
  if (!record || isExpired(record, now)) return { state: 'none' };
  if (current.address !== record.guard.address) return { state: 'blocked', record, reason: ADDRESS_DIFFERS };

  const { ownSource, sources } = record.guard;
  const compared = ownSource ? sources.filter((s) => s.source === ownSource) : sources;
  for (const recorded of compared) {
    const latest = current.lists.filter((l) => l.source === recorded.source).at(-1);
    if (!latest || latest.query !== recorded.query || latest.totalRecords !== recorded.total) {
      return { state: 'blocked', record, reason: LIST_DIFFERS };
    }
  }
  return {
    state: 'resumable',
    record,
    label: `Lanjutkan Batch sebelumnya (${record.progress.processed} dari ${record.total})`,
  };
}

const storageKey = (listKey: string) => BATCH_RECORD_PREFIX + listKey;

/** The record of a Document List; null when none, unreadable, or older than 7 days (then deleted). */
export async function loadBatchRecord(listKey: string, now = Date.now()): Promise<BatchRecord | null> {
  const raw = (await browser.storage.local.get(storageKey(listKey)))[storageKey(listKey)] as
    | (BatchRecord & { v: number })
    | undefined;
  if (!raw || typeof raw !== 'object' || raw.v !== VERSION || !raw.progress || !raw.guard) return null;
  const { v: _v, ...record } = raw;
  if (isExpired(record, now)) {
    await deleteBatchRecord(listKey);
    return null;
  }
  return record;
}

/**
 * Deletes every Batch record older than 7 days. The service worker runs it on
 * install/update and on browser start, so stale records go even when their list
 * is never opened again; `loadBatchRecord` still checks the age on read.
 */
export async function sweepExpiredRecords(now = Date.now()): Promise<void> {
  const stored = await browser.storage.local.get(null);
  const expired = Object.entries(stored)
    .filter(([key, value]) => key.startsWith(BATCH_RECORD_PREFIX) && isStale(value, now))
    .map(([key]) => key);
  if (expired.length) await browser.storage.local.remove(expired);
}

/** A stored record past its age; values without a readable `savedAt` are left to `loadBatchRecord`. */
function isStale(value: unknown, now: number): boolean {
  const savedAt = (value as { savedAt?: unknown } | null)?.savedAt;
  return typeof savedAt === 'number' && now - savedAt > RECORD_MAX_AGE_MS;
}

export async function saveBatchRecord(record: BatchRecord): Promise<void> {
  await browser.storage.local.set({ [storageKey(record.key)]: { v: VERSION, ...record } });
}

export async function deleteBatchRecord(listKey: string): Promise<void> {
  await browser.storage.local.remove(storageKey(listKey));
}

/**
 * The record of a Batch as its view shows it now; null before the Batch
 * started (nothing to resume).
 */
export function recordFromView(key: string, view: BatchView, now: number): BatchRecord | null {
  if (!view.subfolder || !view.guard || !['running', 'paused', 'stopped', 'finished'].includes(view.phase)) return null;
  return {
    key,
    scope: view.scope,
    guard: view.guard,
    progress: {
      page: view.page,
      row: view.row,
      processed: view.processed,
      counts: { ...view.counts },
      failures: [...view.failures],
      nameFallbacks: [...view.nameFallbacks],
      savedFileNames: [...view.savedFileNames],
    },
    total: view.total,
    folder: view.folder,
    subfolder: view.subfolder,
    savedAt: now,
  };
}

/**
 * The record of a stopped Batch after "Coba lagi yang gagal": counts, failures
 * and saved `FileName`s come from the retry, so a later resume does not bring
 * back failures it fixed. Where the Batch stopped (page, row, processed) stays.
 */
export function recordAfterRetry(record: BatchRecord, view: BatchView, now: number): BatchRecord {
  return {
    ...record,
    progress: {
      ...record.progress,
      counts: { ...view.counts },
      failures: [...view.failures],
      nameFallbacks: [...view.nameFallbacks],
      savedFileNames: [...view.savedFileNames],
    },
    savedAt: now,
  };
}
