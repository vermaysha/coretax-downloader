// Messages between extension parts (runtime / tabs messaging).

import type { BatchView } from './batchState';
import { detectSaveRoute, type SaveRoute } from './saveRoute';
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

/** An interrupted Batch that can be resumed: "X dari Y". */
export interface ResumableBatch {
  processed: number;
  total: number;
}

/** Content script → popup: the detection report (spec §11). */
export interface ListsReport {
  /**
   * Document Lists, in page order: key (spec §9), rows on this page, header
   * texts and the first row's cells (for naming), and the progress of a Batch
   * record the list's button can resume now (spec §10), else null.
   */
  lists: { key: string; rows: number; headers: string[]; firstRow: string[] | null; resumable: ResumableBatch | null }[];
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
  /** Detected in the sender's window; absent means the folder route. */
  route?: SaveRoute;
}

/** Content script → service worker: write one Document. Answer: `WriteResult`. */
export interface WriteDocumentMessage {
  type: 'ctd:write-document';
  request: WriteRequest;
  route?: SaveRoute;
}

/** Card → service worker: "Sudah dimatikan, mulai" on the Downloads warning (spec §7). */
export interface ConfirmDownloadsWarningMessage {
  type: 'ctd:confirm-downloads-warning';
}

/** Card → service worker: "Buka folder" on the fallback route (`downloads.show`). */
export interface ShowLastDownloadMessage {
  type: 'ctd:show-last-download';
}

export type ExtensionMessage =
  | GetListsMessage
  | OpenSettingsMessage
  | OpenFolderPageMessage
  | FolderAccessMessage
  | WriteDocumentMessage
  | ConfirmDownloadsWarningMessage
  | ShowLastDownloadMessage;

export type { WriteResult, WriterAccess };

/** Asks the service worker for save access on this browser's route. */
export async function requestFolderAccess(route?: SaveRoute): Promise<WriterAccess> {
  const message = { type: 'ctd:folder-access', route: route ?? (await detectSaveRoute()) } satisfies FolderAccessMessage;
  return (await browser.runtime.sendMessage(message)) as WriterAccess;
}

/** Asks the service worker to write one Document on `route`. */
export async function writeDocument(request: WriteRequest, route: SaveRoute): Promise<WriteResult> {
  return (await browser.runtime.sendMessage({ type: 'ctd:write-document', request, route } satisfies WriteDocumentMessage)) as WriteResult;
}

/** Asks the service worker to open the folder page. */
export function openFolderPage(): void {
  void browser.runtime.sendMessage({ type: 'ctd:open-folder-page' } satisfies OpenFolderPageMessage);
}

/** One-line folder state for the popover and popup summaries. */
export function folderSummary(access: WriterAccess): string {
  if (access.state === 'none') return 'belum dipilih';
  if (access.state === 'granted') return access.folder;
  if (access.state === 'downloads-permission') return 'Downloads (perlu izin)';
  return `${access.folder} (perlu izin)`;
}
