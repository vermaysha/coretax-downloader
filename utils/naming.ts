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
  /** The row the Document came from, read at click time ("per kolom"). */
  row?: HTMLTableRowElement;
}

/** A Document's name, before free-name suffixing. */
export interface DocumentName {
  name: string;
  /** Set when "per kolom" fell back to the server `FileName`: why, for the report (spec §8). */
  fallback?: string;
}

/** Names one Document: "asli" is {@link originalName}, "per kolom" is {@link columnNaming}. */
export type NamingFn = (input: NamingInput) => DocumentName;

/** Mode "asli": the server `FileName`, cleaned. */
export const originalName: NamingFn = ({ fileName }) => ({ name: cleanFileName(fileName ?? '') });

/** The "per kolom" choice for one Document List (spec §8). */
export interface ColumnChoice {
  /** Header texts, in name order. */
  columns: string[];
  separator: string;
}

/** Header or cell text as the user sees it: trimmed, inner spaces collapsed. */
export function cellText(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * "Per kolom": the picked columns' cells joined by the separator, cleaned. A
 * missing header or an empty cell gives the server `FileName` and a reason.
 */
export function nameFromCells({
  headers,
  cells,
  columns,
  separator,
  fileName,
}: ColumnChoice & { headers: string[]; cells: string[]; fileName: string | null }): DocumentName {
  const original = (fallback: string) => ({ ...originalName({ fileName }), fallback });
  if (columns.length === 0) return original('tidak ada kolom dipilih');
  const normalised = headers.map((h) => h.replace(/\s+/g, ' ').trim());
  const parts: string[] = [];
  for (const column of columns) {
    const index = normalised.indexOf(column.replace(/\s+/g, ' ').trim());
    if (index < 0) return original(`kolom "${column}" tidak ada lagi`);
    const text = (cells[index] ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return original(`kolom "${column}" kosong`);
    parts.push(text);
  }
  return { name: cleanFileName(parts.join(separator)) };
}

/** Header texts of a Document List (its first header row), in column order. */
export function headerTexts(table: HTMLTableElement): string[] {
  const head = table.querySelector(':scope > thead > tr');
  return head ? cellsOf(head).map(cellText) : [];
}

/**
 * Cell texts of one row, in column order, without the column label a
 * responsive table repeats inside each cell (PrimeNG's `.p-column-title`, or
 * any leading element whose text is the column's header).
 */
export function rowTexts(row: HTMLTableRowElement): string[] {
  const table = row.closest('table');
  const headers = table ? headerTexts(table) : [];
  return cellsOf(row).map((cell, i) => cellText(withoutLabel(cell, headers[i] ?? '')));
}

function withoutLabel(cell: Element, header: string): Element {
  const copy = cell.cloneNode(true) as Element;
  copy.querySelectorAll('.p-column-title').forEach((label) => label.remove());
  const lead = copy.firstElementChild;
  if (header && lead && cellText(lead) === header && cellText(copy) !== header) lead.remove();
  return copy;
}

function cellsOf(row: Element): Element[] {
  return [...row.children].filter((c) => c.tagName === 'TD' || c.tagName === 'TH');
}

/** Mode "per kolom": reads the clicked row's cells at click time. */
export function columnNaming(choice: ColumnChoice): NamingFn {
  return ({ fileName, row }) => {
    const table = row?.closest('table');
    if (!row || !table) return { ...originalName({ fileName }), fallback: 'baris tidak terbaca' };
    return nameFromCells({ ...choice, headers: headerTexts(table), cells: rowTexts(row), fileName });
  };
}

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
