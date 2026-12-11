// File and folder names (spec §8).

/** Longest file name the extension writes, `.pdf` included. */
export const MAX_FILE_NAME = 150;
/** Default Batch subfolder format (spec §9). */
export const DEFAULT_SUBFOLDER_FORMAT = '{judul halaman} {tanggal} {jam}';

const FALLBACK_FILE = 'dokumen';
const FALLBACK_FOLDER = 'Batch';
const PDF = /\.pdf$/i;

/** What a naming function may use to name one Document. */
export interface NamingInput {
  /** The server `FileName` of the Document response. */
  fileName: string | null;
  /** The row the Document came from, read at click time (ticket 24, "per kolom"). */
  row?: HTMLTableRowElement;
}

/**
 * Names one Document, before free-name suffixing. Ticket 24 adds a "per kolom"
 * naming function; "asli" is {@link originalName}.
 */
export type NamingFn = (input: NamingInput) => string;

/** Mode "asli": the server `FileName`, cleaned. */
export const originalName: NamingFn = ({ fileName }) => cleanFileName(fileName ?? '');

/** `/ \ : * ? " < > |`, `%` and control characters → `_`; trim spaces and dots. */
function cleanSegment(name: string): string {
  return name.replace(/[/\\:*?"<>|%\u0000-\u001f\u007f]/g, '_').replace(/^[\s.]+|[\s.]+$/g, '');
}

/** A safe file name: cleaned, ending in `.pdf`, at most 150 characters. */
export function cleanFileName(name: string): string {
  let cleaned = cleanSegment(name);
  if (PDF.test(cleaned)) cleaned = cleanSegment(cleaned.slice(0, -4)) + cleaned.slice(-4);
  else if (cleaned) cleaned += '.pdf';
  // Only ".pdf" (or nothing) left: use a plain name.
  if (cleaned.length <= 4) cleaned = FALLBACK_FILE + '.pdf';
  return capFileName(cleaned);
}

/** A safe folder name (one path segment). */
export function cleanFolderName(name: string): string {
  return cleanSegment(name).slice(0, MAX_FILE_NAME).replace(/[\s.]+$/, '') || FALLBACK_FOLDER;
}

function capFileName(name: string, suffix = ''): string {
  const ext = name.slice(-4);
  const stem = name.slice(0, -4);
  return stem.slice(0, MAX_FILE_NAME - ext.length - suffix.length) + suffix + ext;
}

/**
 * The first free name: `name`, then `name (2)`, `name (3)`… before `.pdf`,
 * staying within 150 characters (spec §8: never overwrite).
 */
export async function freeName(name: string, exists: (candidate: string) => Promise<boolean>): Promise<string> {
  for (let n = 1; n < 10_000; n++) {
    const candidate = n === 1 ? name : capFileName(name, ` (${n})`);
    if (!(await exists(candidate))) return candidate;
  }
  throw new Error('Tidak ada nama file yang bebas');
}

/** The Batch subfolder: `{judul halaman} {tanggal} {jam}` by default, e.g. `Pajak Keluaran 2026-12-11 14.30`. */
export function batchSubfolder({ title, at, format = DEFAULT_SUBFOLDER_FORMAT }: { title: string; at: Date; format?: string }) {
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  const time = `${pad(at.getHours())}.${pad(at.getMinutes())}`;
  const raw = format
    .replaceAll('{judul halaman}', title.trim())
    .replaceAll('{tanggal}', date)
    .replaceAll('{jam}', time);
  return cleanFolderName(raw);
}
