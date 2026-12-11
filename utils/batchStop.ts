// Why a Batch ends early, as an error the runner catches and turns into its
// 'stopped' event (spec §5, §6). Thrown by the runner and by the list watch.

import type { ShapeReport, StopCause } from './batchState';

export const STOPPED_BY_USER = 'Dihentikan oleh Anda. File yang sudah tersimpan tetap ada.';
/** HTTP 401/403 or a non-JSON answer. */
export const SESSION_ENDED = 'Sesi Coretax berakhir. Silakan login lagi, lalu jalankan ulang.';
/** The tab left the Document List: a navigation or an expired session, the Batch cannot tell which. */
export const LEFT_LIST =
  'Halaman berpindah atau sesi Coretax berakhir. Silakan buka lagi daftarnya (login lagi bila perlu), lalu jalankan ulang.';
export const LIST_CHANGED = 'Daftar berubah selama Batch (filter, urutan atau halaman diubah). File yang sudah tersimpan tetap ada.';
export const CORETAX_CHANGED = 'Coretax berubah; extension perlu diperbarui';
export const PAGE_TIMEOUT = 'Halaman tidak selesai dimuat';

/** Ends a Batch with a known cause; caught in `runBatch` / `retryFailures`. */
export class BatchStop extends Error {
  constructor(
    readonly stopCause: StopCause,
    message: string,
    readonly report?: ShapeReport,
  ) {
    super(message);
  }
}
