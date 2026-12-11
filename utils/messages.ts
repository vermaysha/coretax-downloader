// Messages between extension parts (runtime / tabs messaging).

import type { BatchView } from './batchState';
import type { WriteRequest, WriteResult, WriterAccess } from './writer';

/** Popup → content script: which Document Lists does this tab have? */
export interface GetListsMessage {
  type: 'ctd:get-lists';
}

/** A Batch in this tab, for the popup (spec §11). */
export interface BatchStatus {
  /** Document List key. */
  key: string;
  phase: BatchView['phase'];
  processed: number;
  total: number;
}

/** Content script → popup: the detection report (spec §11). */
export interface ListsReport {
  /** Document Lists, in page order: key (spec §9), rows on this page, header texts and the first row's cells (for naming). */
  lists: { key: string; rows: number; headers: string[]; firstRow: string[] | null }[];
  /** PDF-looking icons sit in table rows that the §3 rule did not accept. */
  unrecognisedPdfHints: boolean;
  /** The Batch running (or waiting for folder access) in this tab, if any. */
  batch: BatchStatus | null;
}

/** Content script → service worker: open the extension settings (the popup). */
export interface OpenSettingsMessage {
  type: 'ctd:open-settings';
}

/** Any part → service worker: open the folder page as a tab (spec §7). */
export interface OpenFolderPageMessage {
  type: 'ctd:open-folder-page';
}

/** Content script / popup → service worker: folder access now. Answer: `WriterAccess`. */
export interface FolderAccessMessage {
  type: 'ctd:folder-access';
}

/** Content script → service worker: write one Document. Answer: `WriteResult`. */
export interface WriteDocumentMessage {
  type: 'ctd:write-document';
  request: WriteRequest;
}

export type ExtensionMessage =
  | GetListsMessage
  | OpenSettingsMessage
  | OpenFolderPageMessage
  | FolderAccessMessage
  | WriteDocumentMessage;

export type { WriteResult, WriterAccess };

/** Asks the service worker for folder access. */
export async function requestFolderAccess(): Promise<WriterAccess> {
  return (await browser.runtime.sendMessage({ type: 'ctd:folder-access' } satisfies FolderAccessMessage)) as WriterAccess;
}

/** Asks the service worker to open the folder page. */
export function openFolderPage(): void {
  void browser.runtime.sendMessage({ type: 'ctd:open-folder-page' } satisfies OpenFolderPageMessage);
}

/** One-line folder state for the popover and popup summaries. */
export function folderSummary(access: WriterAccess): string {
  if (access.state === 'none') return 'belum dipilih';
  if (access.state === 'granted') return access.folder;
  return `${access.folder} (perlu izin)`;
}
