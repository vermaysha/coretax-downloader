// The Batch's event stream and the view the card renders from it (spec §11).
// The runner only emits events; `reduceBatch` folds them into a view. Later
// tickets add events (page moves, pause, unrecognised shape) and fields here.

import type { BatchScope } from './batch';
import type { WriterAccess } from './writer';

export type BatchEvent =
  /** Checking folder access at the start of the Batch. */
  | { type: 'checking'; scope: BatchScope }
  /** No access: the card shows "Pilih folder dulu" / "Akses folder diperlukan". */
  | { type: 'access-needed'; access: Exclude<WriterAccess, { state: 'granted' }> }
  | { type: 'started'; scope: BatchScope; total: number; page: number; folder: string; subfolder: string }
  /** About to click a PDF button. Rows and Documents are 1-based. */
  | { type: 'document'; row: number; document: number }
  | { type: 'saved'; row: number; document: number; name: string }
  | { type: 'failed'; row: number; document: number; reason: string }
  | { type: 'duplicate'; row: number; document: number; name: string }
  /** A saved Document used its original name: a "per kolom" cell was empty or its header gone (spec §8). */
  | { type: 'name-fallback'; row: number; document: number; reason: string }
  | { type: 'no-document'; row: number }
  /** The Batch moved to another page (1-based). */
  | { type: 'page'; page: number }
  /** Rows in scope changed, e.g. once `TotalRecords` is known. */
  | { type: 'total'; total: number }
  /** Spec §5: `TotalRecords` disagrees with the rows processed; a warning, not a failure. */
  | { type: 'mismatch'; totalRecords: number; processed: number }
  /** Every Document of a row was handled. */
  | { type: 'row-done'; row: number }
  | { type: 'finished' }
  | { type: 'stopped'; reason: string };

export interface BatchFailure {
  /** 1-based page the row was on. */
  page: number;
  row: number;
  document: number;
  reason: string;
}

export interface BatchView {
  phase: 'idle' | 'checking' | 'access-needed' | 'running' | 'finished' | 'stopped';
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
  /** Where the Batch is now, e.g. "baris 3, dokumen 1". */
  current: string;
  counts: { saved: number; failed: number; noDocument: number; duplicate: number };
  failures: BatchFailure[];
  /** Documents saved under their original name instead of the column name. */
  nameFallbacks: BatchFailure[];
  stopReason: string;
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
    current: '',
    counts: { saved: 0, failed: 0, noDocument: 0, duplicate: 0 },
    failures: [],
    nameFallbacks: [],
    stopReason: '',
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
    case 'started':
      return { ...view, phase: 'running', accessState: '', scope: event.scope, total: event.total, page: event.page, folder: event.folder, subfolder: event.subfolder };
    case 'document':
      return { ...view, current: `baris ${event.row}, dokumen ${event.document}` };
    case 'saved':
      return { ...view, current: event.name, counts: { ...counts, saved: counts.saved + 1 } };
    case 'failed':
      return {
        ...view,
        counts: { ...counts, failed: counts.failed + 1 },
        failures: [...view.failures, { page: view.page, row: event.row, document: event.document, reason: event.reason }],
      };
    case 'duplicate':
      return { ...view, counts: { ...counts, duplicate: counts.duplicate + 1 } };
    case 'name-fallback':
      return { ...view, nameFallbacks: [...view.nameFallbacks, { page: view.page, row: event.row, document: event.document, reason: event.reason }] };
    case 'no-document':
      return { ...view, counts: { ...counts, noDocument: counts.noDocument + 1 } };
    case 'page':
      return { ...view, page: event.page };
    case 'total':
      return { ...view, total: event.total };
    case 'mismatch':
      return { ...view, warning: `Coretax melaporkan ${event.totalRecords} baris, tetapi ${event.processed} baris diproses.` };
    case 'row-done':
      return { ...view, processed: view.processed + 1 };
    case 'finished':
      return { ...view, phase: 'finished', current: '' };
    case 'stopped':
      return { ...view, phase: 'stopped', current: '', stopReason: event.reason };
  }
}
