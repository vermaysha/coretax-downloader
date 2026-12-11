import { LISTS, type ListKind } from './site';

export interface ReplicaRow {
  id: string;
  /** Cell text keyed by column header. */
  cells: Record<string, string>;
  /**
   * PDF buttons in the row's action cell, in order. Default: one enabled.
   * An empty array is a row with no Document.
   */
  pdfButtons?: ('enabled' | 'disabled')[];
}

const NAMES = ['PT Contoh Makmur', 'CV Fiktif Jaya', 'PT Sampel Abadi', 'UD Rekaan Sentosa'];

/** Deterministic fictional rows for one list. Ids are `<prefix>-001`, `<prefix>-002`, ... */
export function fictionalRows(kind: ListKind, count: number): ReplicaRow[] {
  const site = LISTS[kind];
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const id = `${site.idPrefix}-${String(n).padStart(3, '0')}`;
    const [number, name, date, amount] = site.columns;
    return {
      id,
      cells: {
        [number!]: `${site.idPrefix}${String(9000000 + n)}`,
        [name!]: NAMES[i % NAMES.length]!,
        [date!]: `2026-0${(i % 9) + 1}-15`,
        [amount!]: String(1_000_000 * n),
      },
    };
  });
}
