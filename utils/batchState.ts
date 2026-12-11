// The Batch's event stream and the view the card renders from it (spec §11).
// The runner only emits events; `reduceBatch` folds them into a view. Later
// tickets add events and fields here.

import type { BatchScope } from './batch';
import type { WriterAccess } from './writer';

export type BatchEvent =
  /** Checking folder access at the start of the Batch. */
  | { type: 'checking'; scope: BatchScope }
  /** No access: the card shows "Pilih folder dulu" / "Akses folder diperlukan". */
  | { type: 'access-needed'; access: Exclude<WriterAccess, { state: 'granted' }> }
  /** `carried`: what a resumed Batch had already done (spec §10). */
  | { type: 'started'; scope: BatchScope; total: number; page: number; folder: string; subfolder: string; carried?: BatchProgress }
  /** About to click a PDF button. Rows and Documents are 1-based. */
  | { type: 'document'; row: number; document: number }
  /** `fileName`: the server's `FileName`, kept for the duplicate rule across a resume. */
  | { type: 'saved'; row: number; document: number; name: string; fileName?: string | null }
  /** The failure list keeps it, page included, for "Coba lagi yang gagal". */
  | ({ type: 'failed' } & BatchFailure)
  | { type: 'duplicate'; row: number; document: number; name: string }
  /** A saved Document used its original name: a "per kolom" cell was empty or its header gone (spec §8). */
  | ({ type: 'name-fallback' } & BatchFailure)
  | { type: 'no-document'; row: number }
  /** The Batch moved to another page (1-based). */
  | { type: 'page'; page: number }
  /** The list the Batch walks, as known now: a Batch record's guard (spec §10). */
  | { type: 'guard'; guard: ListGuard }
  /** Rows in scope changed, e.g. once `TotalRecords` is known. */
  | { type: 'total'; total: number }
  /** Spec §5: `TotalRecords` disagrees with the rows processed; a warning, not a failure. */
  | { type: 'mismatch'; totalRecords: number; processed: number }
  /** Every Document of a row was handled. */
  | { type: 'row-done'; row: number }
  /** Spec §6: five failed Documents in a row; the card asks "Lanjutkan" / "Hentikan". */
  | { type: 'paused'; message: string }
  | { type: 'resumed' }
  /** "Coba lagi yang gagal": `count` failed Documents are fetched again. */
  | { type: 'retrying'; count: number }
  | { type: 'finished' }
  | { type: 'stopped'; cause: StopCause; reason: string; report?: ShapeReport };

/** Why a Batch stopped; plain data, so a Batch record can keep it (spec §10). */
export type StopCause =
  /** "Hentikan" or "Batal", also while paused. */
  | 'user'
  /** Spec §6: HTTP 401/403, a non-JSON answer, or the tab left the Document List page. */
  | 'session'
  /** Spec §6: the list did not settle within the page limit. */
  | 'page-timeout'
  /** Spec §5: filter, sort, page or page size changed under the Batch. */
  | 'list-changed'
  /** Spec §4 point 4: a response that is not the shared envelope. */
  | 'unrecognised'
  | 'error';

/** "Salin info untuk laporan" (spec §11): names and counts only, never values. */
export interface ShapeReport {
  /** Page path without query. */
  path: string;
  /** Field names of the unrecognised response. */
  fields: string[];
  /** Columns of the Document List table. */
  columns: number;
}

/** Where a Document sits in the Batch: page, row and its PDF button in the row, all 1-based. */
export interface DocumentAt {
  page: number;
  row: number;
  document: number;
}

export interface BatchFailure extends DocumentAt {
  reason: string;
  /** PDF buttons in the row; absent in records written before it was kept. */
  pdfButtons?: number;
  /** The server's `FileName`, when a response arrived. */
  fileName?: string;
}

/**
 * A failure as the end report lists it: page, row and the server's `FileName`;
 * the PDF button only when the row has more than one.
 */
export function failureLabel(f: BatchFailure): string {
  const parts = [`Halaman ${f.page}`, `baris ${f.row}`];
  if ((f.pdfButtons ?? 1) > 1) parts.push(`PDF ke-${f.document}`);
  if (f.fileName) parts.push(f.fileName);
  return parts.join(' · ');
}

/** What identifies the list a Batch walked (spec §5, §10 guard). */
export interface ListGuard {
  address: string;
  /** Source of the Batch's own page moves, if any. */
  own: string | null;
  sources: { source: string; query: string | null; total: number }[];
}

/**
 * Where a Batch is and what it has done so far: what a Batch record keeps and
 * a resumed Batch carries on (spec §10).
 */
export interface BatchProgress {
  /** 1-based page the Batch is on. */
  page: number;
  /** Rows of `page` already finished (the last finished row, 1-based; 0 = none). */
  row: number;
  /** Rows finished over the whole Batch. */
  processed: number;
  counts: BatchView['counts'];
  failures: BatchFailure[];
  nameFallbacks: BatchFailure[];
  /** `FileName`s saved, for the duplicate rule. */
  savedFileNames: string[];
}

export interface BatchView {
  phase: 'idle' | 'checking' | 'access-needed' | 'running' | 'paused' | 'finished' | 'stopped';
  scope: BatchScope;
  /** Card heading while access is missing. */
  accessTitle: string;
  /** What is missing while phase is 'access-needed' (the card picks its buttons by it). */
  accessState: Exclude<WriterAccess, { state: 'granted' }>['state'] | '';
  folder: string;
  subfolder: string;
  /** Rows in scope ("X dari Y baris"). */
  total: number;
  processed: number;
  page: number;
  /** Rows of `page` finished (the last finished row, 1-based; 0 = none). */
  row: number;
  /** `FileName`s saved, for the duplicate rule across a resume. */
  savedFileNames: string[];
  /** The list the Batch walks; null before it started. */
  guard: ListGuard | null;
  /** Where the Batch is now, e.g. "baris 3, dokumen 1". */
  current: string;
  counts: { saved: number; failed: number; noDocument: number; duplicate: number };
  failures: BatchFailure[];
  /** Documents saved under their original name instead of the column name. */
  nameFallbacks: BatchFailure[];
  stopReason: string;
  /** Why it stopped; '' unless phase is 'stopped'. */
  stopCause: StopCause | '';
  /** Unrecognised response shape for "Salin info untuk laporan"; null otherwise. */
  report: ShapeReport | null;
  /** "5 dokumen terakhir gagal: …" while paused. */
  pauseMessage: string;
  /** Failed Documents being fetched again; 0 outside "Coba lagi yang gagal". */
  retrying: number;
  /** `TotalRecords` mismatch for the end report; '' when none. */
  warning: string;
}

const ACCESS_TITLES: Record<BatchView['accessState'] & string, string> = {
  '': '',
  none: 'Pilih folder dulu',
  prompt: 'Akses folder diperlukan',
  denied: 'Akses folder diperlukan',
  'downloads-permission': 'Browser ini tidak mendukung pilih folder; izinkan extension menyimpan lewat Downloads',
  'downloads-warning': 'Matikan "Tanyakan lokasi penyimpanan setiap file sebelum mendownload"',
};

export function initialView(): BatchView {
  return {
    phase: 'idle',
    scope: 'page',
    accessTitle: '',
    accessState: '',
    folder: '',
    subfolder: '',
    total: 0,
    processed: 0,
    page: 1,
    row: 0,
    savedFileNames: [],
    guard: null,
    current: '',
    counts: { saved: 0, failed: 0, noDocument: 0, duplicate: 0 },
    failures: [],
    nameFallbacks: [],
    stopReason: '',
    stopCause: '',
    report: null,
    pauseMessage: '',
    retrying: 0,
    warning: '',
  };
}

export function reduceBatch(view: BatchView, event: BatchEvent): BatchView {
  const counts = view.counts;
  switch (event.type) {
    case 'checking':
      return { ...initialView(), phase: 'checking', scope: event.scope };
    case 'access-needed':
      return {
        ...view,
        phase: 'access-needed',
        accessTitle: ACCESS_TITLES[event.access.state],
        accessState: event.access.state,
        folder: 'folder' in event.access ? event.access.folder : '',
      };
    case 'started': {
      const c = event.carried;
      const carried = c
        ? { row: c.row, processed: c.processed, counts: { ...c.counts }, failures: [...c.failures], nameFallbacks: [...c.nameFallbacks], savedFileNames: [...c.savedFileNames] }
        : {};
      return { ...view, phase: 'running', accessState: '', scope: event.scope, total: event.total, page: event.page, folder: event.folder, subfolder: event.subfolder, ...carried };
    }
    case 'document':
      return { ...view, current: `baris ${event.row}, dokumen ${event.document}` };
    case 'saved':
      return {
        ...view,
        current: event.name,
        counts: { ...counts, saved: counts.saved + 1 },
        savedFileNames: event.fileName && !view.savedFileNames.includes(event.fileName) ? [...view.savedFileNames, event.fileName] : view.savedFileNames,
      };
    case 'failed': {
      const { type: _type, ...failure } = event;
      return { ...view, counts: { ...counts, failed: counts.failed + 1 }, failures: [...view.failures, failure] };
    }
    case 'duplicate':
      return { ...view, counts: { ...counts, duplicate: counts.duplicate + 1 } };
    case 'name-fallback': {
      const { type: _type, ...fallback } = event;
      return { ...view, nameFallbacks: [...view.nameFallbacks, fallback] };
    }
    case 'no-document':
      return { ...view, counts: { ...counts, noDocument: counts.noDocument + 1 } };
    case 'page':
      return { ...view, page: event.page, row: 0 };
    case 'guard':
      return { ...view, guard: event.guard };
    case 'total':
      return { ...view, total: event.total };
    case 'mismatch':
      return { ...view, warning: `Coretax melaporkan ${event.totalRecords} baris, tetapi ${event.processed} baris diproses.` };
    case 'row-done':
      return { ...view, processed: view.processed + 1, row: event.row };
    case 'paused':
      return { ...view, phase: 'paused', pauseMessage: `5 dokumen terakhir gagal: ${event.message}` };
    case 'resumed':
      return { ...view, phase: 'running', pauseMessage: '' };
    case 'retrying':
      // The failures are fetched again: those that fail again come back into the list.
      return {
        ...view,
        phase: 'running',
        retrying: event.count,
        failures: [],
        counts: { ...counts, failed: 0 },
        stopReason: '',
        stopCause: '',
        report: null,
      };
    case 'finished':
      return { ...view, phase: 'finished', current: '', pauseMessage: '' };
    case 'stopped':
      return {
        ...view,
        phase: 'stopped',
        current: '',
        pauseMessage: '',
        stopReason: event.reason,
        stopCause: event.cause,
        report: event.report ?? null,
      };
  }
}
