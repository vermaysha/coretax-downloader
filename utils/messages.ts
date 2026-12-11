// Messages between extension parts (runtime / tabs messaging).

/** Popup → content script: which Document Lists does this tab have? */
export interface GetListsMessage {
  type: 'ctd:get-lists';
}

/** Content script → popup: the detection report (spec §11). */
export interface ListsReport {
  /** Document List keys (spec §9), in page order. */
  lists: { key: string; rows: number }[];
  /** PDF-looking icons sit in table rows that the §3 rule did not accept. */
  unrecognisedPdfHints: boolean;
}

/** Content script → service worker: open the extension settings (the popup). */
export interface OpenSettingsMessage {
  type: 'ctd:open-settings';
}

export type ExtensionMessage = GetListsMessage | OpenSettingsMessage;
