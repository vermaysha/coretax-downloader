---
status: accepted
---

# Click the PDF button and catch the response, instead of calling Coretax's API

Coretax delivers a Document as base64 inside a JSON response when the row's PDF button is clicked; the page then saves it. To fetch a Document, the extension clicks that button, reads the response in the page's main world, and saves the PDF itself. It never calls a Coretax endpoint and never handles tokens. We chose this because the download endpoint and request body differ in every module, while the button (an icon with class `pi-file-pdf`) and the response envelope (`IsDownloadFile`, `Content`, `FileName`) are the same everywhere we looked, which is what lets one extension work on any Document List with no per-module code.

## Considered Options

- **Call the download API directly.** Faster and independent of the DOM, but it needs the endpoint, the body fields, and the source of each field for every module, plus the page's auth. Each new or changed module would need new code.
- **Click the button and let the page save.** The simplest, and what clicking alone gives. Rejected because Chrome shows its "download multiple files" prompt from the second file and again every 50, the extension cannot choose the folder or name, and it cannot tell for certain whether a given Document succeeded.

## Consequences

- Documents are fetched one at a time: sequence is how a response is matched to its row.
- The page's own save must be held back while a Batch runs, or every Document is saved twice.
- The extension depends on two things Coretax can change without notice: the button's icon class and the response envelope. If the envelope is no longer recognised, a Batch stops with a clear message; it does not fall back to the page's save.
- The extension patches `XMLHttpRequest` on Coretax pages. It attends only to responses that declare themselves a file download, plus the `TotalRecords` count from list responses, and only passes them on during a Batch.

Evidence and the full decision are in `.scratch/pdf-batch-downloader/issues/01-observe-the-live-portal.md` and `03-how-a-document-is-fetched.md`.

Superseded in part by [ADR 0002](0002-save-into-a-folder-the-user-picks.md): the extension saves into a folder the user picks, and uses `chrome.downloads` only as a fallback.

## Amendment (2026-12-11)

The catcher also keeps, in page memory only, the latest `TotalRecords` and list request parameters (filter, sort, page size, first row) of each list on the page, and answers the content script's `peek` with them outside a Batch. The content script needs them to know a list's total when a Batch starts without a fresh list request, and to check a Batch record's guard before offering "Lanjutkan Batch sebelumnya" (spec §5, §10). Nothing of this is stored: it lives as long as the page does. Approved by the human on 2026-12-11.
