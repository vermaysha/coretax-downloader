---
status: accepted
---

# Save into a folder the user picks, falling back to chrome.downloads

The extension writes each Document into a folder the user picks once, through the File System Access API: the service worker writes through a directory handle kept in the extension's IndexedDB. It uses `chrome.downloads` only where the browser lacks the API. We chose this because, when Chrome's "Ask where to save each file before downloading" setting is on, every `chrome.downloads` save opens a Save As dialog, so a Batch of hundreds cannot run unattended. An extension can neither read nor override that setting. Writes through a picked folder are not downloads, so the setting does not apply, and the folder can be anywhere, not only inside Downloads.

## Considered Options

- **`chrome.downloads` only.** Simplest, and proven to work. Rejected as the main route because it depends on the user turning off a browser setting first; the first live test hit one dialog per PDF.
- **One ZIP per Batch.** One dialog at most. Rejected earlier: memory for hundreds of PDFs, and an interrupted Batch loses everything.

## Consequences

- The folder must be granted from an extension page opened as a tab. A grant made in the popup is silent and lapses when the popup closes; the tab offers "Allow on every visit", which outlives the tab. At the start of every Batch the service worker checks `queryPermission` and, if it is not granted, the user is sent to that tab.
- Brave ships without the API (it is behind a flag), so the `chrome.downloads` fallback stays: an offscreen document (`BLOBS`) mints a blob URL, and the user gets the one-time "Ask where to save" warning there. The extension therefore keeps the `downloads` and `offscreen` permissions for the fallback.
- Chrome does not add ` (2)` on this route; the extension finds a free name itself.
- The folder picker refuses the home, Desktop, Documents and Downloads folders themselves; the UI must explain that a subfolder is needed.

Evidence: `.scratch/pdf-batch-downloader/research/can-a-batch-write-to-a-folder-the-user-picks.md` and `issues/08-can-the-extension-save-a-caught-document.md`.
