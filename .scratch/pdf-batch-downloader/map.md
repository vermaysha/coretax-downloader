# Map: PDF Batch Downloader

Label: wayfinder:map

## Destination

An implementation-ready spec at `.scratch/pdf-batch-downloader/spec.md` for a new Chromium MV3 extension that runs a Batch over any Coretax Document List: one click downloads every Document as its own PDF. The map writes no extension code; it ends when nothing is left to decide before the spec can be written and split into build tickets.

## Notes

- **Domain**: Coretax (`coretaxdjp.pajak.go.id`), the DJP tax portal. Use the vocabulary in `GLOSSARY.md` (Document, Document List, Batch).
- **Skills**: `grilling` + `domain-modeling` for grilling tickets; `research` for research tickets; `prototype` for prototype tickets. Look up WXT and Chrome extension APIs with Context7 before stating facts about them.
- **Language**: talk to the user in Indonesian. Code, glossary terms, and technical docs in English; UI text and README in Indonesian.
- **Live portal access needs the human**: they must log in and pick the taxpayer account. Observation is read-only: look at DOM and network, click view/PDF buttons; never submit, change, or delete tax data. The session may be impersonating a taxpayer, so third-party data is visible: keep it out of tickets (redact NPWP, names, tokens).
- **Reference repo** `vermaysha/coretax-downloader` is an Excel table scraper, not a PDF downloader. It holds no knowledge of Coretax's backend; only its generic MV3 skeleton carries over.
- **No git repo yet**: research findings are saved as files under `.scratch/pdf-batch-downloader/research/` instead of on a `research/<name>` branch.

### Settled while charting

These were decided with the user before any ticket existed, so they have no ticket to link:

- Rewrite from scratch in this folder; the old repo is reference only.
- Generic: works on any Document List, with no per-module code.
- Chromium only (Chrome, Edge, Brave), Manifest V3.
- Built with WXT + TypeScript, Svelte for UI.
- Public, open-source release.
- UI is injected into the page next to the Document List's toolbar, with an in-page progress panel; the extension popup is for settings only.
- A Batch has two scopes: every row matching the current filter (across pages), or the current page only.
- Output is separate PDF files in one Downloads subfolder per Batch.
- A failed Document does not stop the Batch; failures are listed at the end with a retry.

## Decisions so far

<!-- one line per resolved ticket: [title](path): gist -->
- [How Chromium MV3 saves many files](issues/02-how-chromium-mv3-saves-many-files.md): `downloads.download` with `filename: 'Folder/x.pdf'` from the service worker saves into a Downloads subfolder with no multi-download prompt and no documented count limit; bytes held by the extension need a blob URL from an offscreen document; page-triggered downloads hit the prompt and can only be renamed via `onDeterminingFilename`.
- [Observe the live portal](issues/01-observe-the-live-portal.md): eBupot and e-Faktur are separate Angular 14 + PrimeNG apps with different table markup, but both mark the row PDF button with `pi-file-pdf` and both return the PDF as base64 inside one shared JSON envelope (`IsDownloadFile`, `Content`, `FileName`); download endpoints and bodies are module-specific; lists are server-paged and the total is only in the list response.
- [How a Document is fetched](issues/03-how-a-document-is-fetched.md): click the row's PDF button so the page makes the request, read the response in the main world, and have the extension save the PDF itself, one Document at a time, holding back the page's own save during a Batch; stop loudly if the response shape changes.
- [How a Document List is recognised](issues/04-how-a-document-list-is-recognised.md): a PDF button is a `<button>` in a `tbody tr` containing `.pi-file-pdf`, and a table with one is a Document List; that rule is the only gate for clicking a row, rechecked before each click; rows without one are reported as "no document"; every PDF button in a row is its own Document; one Batch button per Document List, one Batch per tab; recognition keeps watching the page.
- [How a Batch finds every Document](issues/05-how-a-batch-finds-every-document.md): rewind to page 1, then fetch top to bottom and click next until it is disabled, page size untouched; wait on the list response and rendered rows, never fixed delays; read only `TotalRecords` from list responses to show progress and check completeness; track (page, row), skip duplicate `FileName`s; stop if the list changes under the Batch.
- [How Documents are named](issues/06-how-documents-are-named.md): per Document List the user picks "original" (server `FileName`, default) or "by columns" (picked columns, ordered, with a separator; falls back to original if empty); files go to `<page title date time>/` inside the folder the user picked (amended by ticket 08; `Downloads/Coretax/` only as fallback), never overwritten, cleaned and capped at 150 characters.
- [What the injected UI looks like](issues/07-what-the-injected-ui-looks-like.md): variant A: an "Unduh semua PDF" button in each Document List's toolbar with a scope popover, a floating bottom-right card for progress and the final report with retry, naming and folder settings in the extension popup, no table lock, a one-time warning modal, and a popup that says when no Document List is found.
- [Can a Batch write to a folder the user picks](issues/09-can-a-batch-write-to-a-folder-the-user-picks.md): yes; File System Access writes are not downloads, so there is no per-file prompt whatever "Ask where to save" says, and any non-blocked folder works (not Downloads/Documents/Desktop/home themselves); the popup picks the folder (Chrome 143+) and stores the handle in the extension's IndexedDB; the content script sends base64 to the service worker, and the service worker or an offscreen document writes, with its own ` (2)` suffixing; the user re-allows the folder with one popup click after each browser restart.
- [Can the extension save a caught Document](issues/08-can-the-extension-save-a-caught-document.md): proven live on eBupot and e-Faktur: catch via an `XMLHttpRequest` patch in the main world, hold back the page's save at `dispatchEvent`, and have the service worker write into a folder the user granted from an extension tab ("Allow on every visit"); fall back to `chrome.downloads` via an offscreen blob where the browser lacks the picker (Brave by default); e-Faktur stays on its page after a download.
- [How fast a Batch goes](issues/10-how-fast-a-batch-goes.md): no deliberate pause, one Document at a time; 30 s per Document then it fails, 60 s for a page to settle then the Batch stops; 5 failures in a row pause the Batch for the user; an expired session (401/403, non-envelope response, or leaving the page) stops it with a clear reason; none of this is a user setting.
- [What happens to an interrupted Batch](issues/11-what-happens-to-an-interrupted-batch.md): any cut ends the Batch in place (with a `beforeunload` guard while running); it can be resumed later from its last (page, row) into the same subfolder, only if page address, list `Filters`/sort/`Rows` and `TotalRecords` all match; the record lives in `storage.local`, one per Document List, for at most 7 days.
- [How settings are stored](issues/12-how-settings-are-stored.md): settings in `storage.sync`, Batch records in `storage.local`, the folder handle in IndexedDB; a Document List is keyed by its path without locale/query/hash plus its order on the page (`e-invoice-portal/output-tax#1`); columns stored by header text; defaults "original", `_`, `{page title} {date} {time}`, `Coretax`; one reset that keeps the folder; stored values carry `v: 1`.
- [What permissions and privacy the extension states](issues/13-what-permissions-and-privacy-the-extension-states.md): required permissions are the Coretax host (at install) and `storage`; `downloads` and `offscreen` are optional, requested only on the fallback route; the catcher reads only download responses, `TotalRecords`, the list request body and (by-columns) the row's cells, during a Batch or a resume check; an Indonesian `PRIVACY.md` says nothing leaves the device and there are no analytics.
- [How the extension is distributed](issues/14-how-the-extension-is-distributed.md): Chrome Web Store needs a fee, 2-Step Verification, data disclosures and a privacy policy even for local-only data, and no implied DJP endorsement; Edge takes the same package and forbids claiming to represent a government body; "Load unpacked" needs Developer mode left on and has no auto-update; Brave installs from the Chrome store.
- [How the extension is tested](issues/15-how-the-extension-is-tested.md): Vitest with `WxtVitest` on hand-made fictional fixtures for every rule; Playwright end-to-end tests against a local Coretax replica routed in place of the real host (OPFS stands in for the picked folder); a manual live checklist per release, including the unobserved session-expiry case; CI on every push; a "Salin info untuk laporan" button reports shape changes without sensitive data.
- [Where the extension is published](issues/17-where-the-extension-is-published.md): v0.x as a GitHub Releases zip for Load unpacked, v1.0 on the Chrome Web Store under the human's account (Edge deferred); MIT; named "Unduh PDF Massal untuk Coretax" with its own icon and a non-affiliation disclaimer; declares PII, financial info and website content; unminified store build; reviewers get a replica demo video; Coretax terms checked before the first public release.
- [Write the spec](issues/16-write-the-spec.md): [spec.md](spec.md) written; the build is split into nine `ready-for-agent` tickets, from "Scaffold the extension, tests and Coretax replica" to "Prepare the first release" (`issues/18`–`26`, which are build tickets, not map tickets).

## Not yet specified

Nothing. The destination is reached: every decision is made and the spec is written.

## Out of scope

- **Exporting a Document List to Excel**: what the old repo did; a different problem, possibly a later effort.
- **Firefox and Manifest V2**: Chromium MV3 only.
- **Picking individual rows**: Coretax's own filters are the selection tool in the first version.
- **ZIP output**: separate files were chosen instead.
- **Any language but Indonesian in the UI**.
