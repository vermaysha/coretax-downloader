// Shared Batch vocabulary (spec §5).

/** "Semua hasil filter" (every filtered row, across pages) or "Halaman ini saja". */
export type BatchScope = 'all' | 'page';

/** What the Batch button asks for when "Mulai" is pressed. */
export interface BatchRequest {
  /** Document List key (spec §9), computed when "Mulai" is pressed. */
  key: string;
  table: HTMLTableElement;
  scope: BatchScope;
}
