# Spec: Unduh PDF Massal untuk Coretax

A Chromium Manifest V3 browser extension that downloads every Document of a Coretax Document List in one Batch, each as its own PDF, into a folder the user picks.

This spec gathers the decisions on the [map](map.md). Each section cites the ticket that holds the full reasoning; where they disagree, the later amendment in the ticket wins. Vocabulary: [GLOSSARY.md](../../GLOSSARY.md) (Document, Document List, Batch). Architecture decisions: [ADR 0001](../../docs/adr/0001-click-the-button-and-catch-the-response.md) (click the button and catch the response; its `chrome.downloads` save is superseded by ADR 0002) and [ADR 0002](../../docs/adr/0002-save-into-a-folder-the-user-picks.md) (save into a folder the user picks, with a `chrome.downloads` fallback).

Language: UI text, README and privacy statement in Indonesian; code, comments and technical docs in English. Copy in this spec is the starting text; it may be polished in implementation.

## 1. Scope

In:
- Any Coretax Document List (eBupot, e-Faktur Pajak Keluaran and Pajak Masukan, and any other table that matches §3), with no per-module code.
- Two Batch scopes: every row matching the current filter (across pages), or the current page only.
- Separate PDF files in one subfolder per Batch.

Out (see map): Excel export, Firefox/MV2, picking individual rows, ZIP output, any UI language but Indonesian.

Platform: Chromium browsers (Chrome, Edge, Brave), MV3, `minimum_chrome_version: "122"` (persistent folder permission). Known bug: Chrome 157 on Windows rejects the folder picker (fixed in 158).

Stack: WXT, TypeScript, Svelte (UI). Licence MIT.

## 2. Architecture

| Part | Runs in | Does |
|---|---|---|
| Catcher | Coretax page, main world (unlisted script injected by the content script with `injectScript`, kept in DOM) | Patches `XMLHttpRequest.prototype.send`; reads only what §8 allows; holds back the page's own save during a Batch; talks to the content script by `window.postMessage` with a fixed tag. |
| Content script | Coretax page, isolated world, `document_start`, matches `https://coretaxdjp.pajak.go.id/*` | Recognises Document Lists (§3), injects the Batch button and the card (Svelte), drives the Batch (§4–§6), sends each caught Document to the service worker. |
| Service worker | background | Writes files (§7), checks folder permission, keeps no Batch state of its own beyond a write. |
| Folder page | extension page opened as a tab | Pick folder (`showDirectoryPicker({mode:'readwrite'})`), grant access, show state. |
| Popup | extension action | Settings (§9), detection report, folder state, reset, non-affiliation footer. |
| Offscreen document | `offscreen.html`, reason `BLOBS` | Fallback route only: base64 → Blob → object URL for `downloads.download`. |

Messaging carries the PDF as base64 from content script to service worker (JSON messaging; a handle never travels). Source: [How a Document is fetched](issues/03-how-a-document-is-fetched.md), [Can the extension save a caught Document](issues/08-can-the-extension-save-a-caught-document.md).

## 3. Recognising a Document List

Source: [How a Document List is recognised](issues/04-how-a-document-list-is-recognised.md).

- **PDF button**: a `<button>` inside a `tbody tr` that contains an element with class `pi-file-pdf`. A **Document List** is a table with at least one. Buttons in headers, toolbars, paginators or outside tables never count.
- This rule is the **only** gate for clicking a row, and it is re-checked on the button immediately before each click (e-Faktur re-renders rows after each download). Edit and Cancel buttons are never touched.
- A row with no PDF button, or only a `disabled` one, counts as "no document" (reported, not a failure, not retried). Each PDF button in a row is its own Document.
- Several Document Lists on a page: each gets its own Batch button; one Batch per tab at a time.
- A page with no Document List shows nothing on the page.
- Recognition watches continuously (MutationObserver): the button appears with the first PDF button and goes when the list goes. An empty table is not proof of an empty list (slow first load).
- The only other click a Batch makes is the paginator (§5).

## 4. Fetching one Document

Source: [How a Document is fetched](issues/03-how-a-document-is-fetched.md), [Can the extension save a caught Document](issues/08-can-the-extension-save-a-caught-document.md).

1. Wait until the list has settled (§6), take the row's PDF button by (page, row, button index), re-check §3, click it (`button.click()`).
2. The catcher sees the response. A **Document response** is the shared envelope with `IsDownloadFile: true`: `{IsSuccessful, Message, ErrorType, Payload, Errors, IsDownloadFile, Content, FileName, ContentType, Type, ErrorCode, DocumentId, SystemException}`; `Content` is base64 PDF, `FileName` the server name.
3. Success: `IsSuccessful` true and non-empty `Content`. Failure: `IsSuccessful` false or no content (record `Message`), or no response within the Document time limit (§6).
4. If a response to the click cannot be recognised as the envelope at all, the Batch **stops loudly**: "Coretax berubah; extension perlu diperbarui", with "Salin info untuk laporan" (§11).
5. **Hold back the page's save** while a Batch runs: hook `EventTarget.prototype.dispatchEvent` (synthetic `click` on an anchor with a `blob:` href; this is how Coretax saves), plus `HTMLAnchorElement.prototype.click` and `window.open` for `blob:` URLs. Outside a Batch the page behaves as Coretax made it.
6. Strictly one Document at a time; no parallel clicks.

## 5. Walking a Batch

Source: [How a Batch finds every Document](issues/05-how-a-batch-finds-every-document.md).

- **All filtered rows**: rewind to page 1 by clicking `.p-paginator-prev` until disabled; on each page fetch every Document top to bottom; click `.p-paginator-next`; stop when next has `.p-disabled` and the last page is done. Page size untouched.
- **Current page only**: the rows showing, never the paginator; total = rows on the page.
- Progress is tracked as (page, row index), never element references.
- `TotalRecords` from the list response drives "X dari Y baris" and the end check: a mismatch with rows processed is a warning in the report, not a failure.
- Within a Batch, a Document whose `FileName` equals one already saved is skipped as a duplicate.
- **Stop if the list changes under the Batch**: a list request the Batch did not cause (filter, sort, page turned by the user) or a change of page address stops it, with a report.
- End where it ends: the table stays on the last page.
- Verified: e-Faktur stays on its page when it reloads the list after a download; eBupot does not reload.

## 6. Pace, limits and failures

Source: [How fast a Batch goes](issues/10-how-fast-a-batch-goes.md).

- No deliberate pause; the next Document starts once the previous response arrived and the list settled. Measured: about 1–4 s per Document on e-Faktur, about 1 s on eBupot.
- **Settled** = no loading overlay (`.p-datatable-loading-overlay`) and no table mutations for ~700 ms, after the expected list response (if one is due).
- **Document limit 30 s** after the click → failure "waktu habis", move on.
- **Page limit 60 s** to settle after a page move or reload → the Batch stops: "Halaman tidak selesai dimuat".
- **5 failures in a row** pause the Batch before its next Document: "5 dokumen terakhir gagal: <last server message>" with **Lanjutkan** / **Hentikan**. When the fifth is the Batch's last Document, the Batch finishes with its end report instead. A success resets the count. No automatic retry during a Batch.
- **Expired session**: a download or list response with HTTP 401/403, or a response that is not the JSON envelope → stop with "Sesi Coretax berakhir. Silakan login lagi, lalu jalankan ulang." (resumable, §10). Coretax's real behaviour is unobserved; it is on the release checklist (§13).
- **Address change**: the tab's address changes or the list leaves the page mid-Batch (a navigation, or a session that ended by redirecting) → stop with "Halaman berpindah atau sesi Coretax berakhir. Silakan buka lagi daftarnya (login lagi bila perlu), lalu jalankan ulang." (resumable, §10).
- None of these values is a user setting; they are constants.

## 7. Saving

Source: [Can the extension save a caught Document](issues/08-can-the-extension-save-a-caught-document.md), [ADR 0002](../../docs/adr/0002-save-into-a-folder-the-user-picks.md), research [can-a-batch-write-to-a-folder-the-user-picks](research/can-a-batch-write-to-a-folder-the-user-picks.md).

**Folder route (default, where `showDirectoryPicker` exists):**
- The folder is picked and granted in the **folder page opened as a tab** from the popup or the card, never in the popup itself (a popup grant lapses when the popup closes; the tab offers "Allow on every visit", which outlives it). The handle is stored in the extension's IndexedDB.
- Blocked folders (home, Desktop, Documents, Downloads themselves, system folders) are explained: "Pilih subfolder, misalnya Documents/Coretax". Repeat clicks while the picker is open are ignored.
- At the start of every Batch the service worker calls `queryPermission({mode:'readwrite'})`. Not `granted` → the card shows "Akses folder diperlukan" with a button that opens the folder page; the Batch starts after access is back. No folder picked yet → same, "Pilih folder dulu".
- Write: `<picked>/<Batch subfolder>/<name>` via `getDirectoryHandle(sub, {create:true})`, a free name (extension adds ` (2)`, ` (3)`…), `createWritable` → write → close. A file appears only when complete.

**Fallback route (no picker, e.g. Brave by default):**
- On the first Batch the card says "Browser ini tidak mendukung pilih folder; izinkan extension menyimpan lewat Downloads" with a button to the folder page, which calls `permissions.request({permissions:['downloads','offscreen']})`. The request is made there because content scripts have no permissions API.
- One-time warning modal to turn off "Tanyakan lokasi penyimpanan setiap file sebelum mendownload" ("Sudah dimatikan, mulai" / "Batal"); the extension cannot read that setting.
- Offscreen document mints a blob URL; service worker calls `downloads.download({url, filename: 'Coretax/<Batch subfolder>/<name>', conflictAction:'uniquify', saveAs:false})`, waits for `complete`, revokes the URL. Parent folder default `Coretax`, configurable.
- Do not use `byExtensionId` to tell page downloads from the extension's own (absent on the extension's own).

## 8. Naming

Source: [How Documents are named](issues/06-how-documents-are-named.md), [How settings are stored](issues/12-how-settings-are-stored.md).

- Per Document List, mode **"asli"** (default: server `FileName`) or **"per kolom"**: picked columns (by header text), ordered, separator (default `_`), preview from the first row. Cell text is read from the row at click time. A missing/empty column, or headers that no longer match, → that Document uses the original name, and the report says so.
- **Batch subfolder** default `{judul halaman} {tanggal} {jam}`, e.g. `Pajak Keluaran 2026-12-11 14.30`; title = the page heading; format configurable.
- **Cleaning**: `/ \ : * ? " < > |`, `%` and control characters → `_`; trim leading/trailing spaces and dots; cap the file name at 150 characters keeping `.pdf`.
- Never overwrite: ` (2)`, ` (3)`… Distinct from the duplicate-`FileName` skip (§5).

## 9. Settings and stored data

Source: [How settings are stored](issues/12-how-settings-are-stored.md).

| Data | Store |
|---|---|
| Per-list naming mode, columns, separator; subfolder format; fallback parent folder | `storage.sync` |
| Batch records (§10) | `storage.local` |
| Picked folder handle | IndexedDB (extension origin) |

- **Document List key**: page path without the locale segment, query and hash, plus the list's order among Document Lists on the page: `/e-invoice-portal/id-ID/output-tax` → `e-invoice-portal/output-tax#1`. Settings and Batch records share it.
- Defaults: "asli", `_`, `{judul halaman} {tanggal} {jam}`, `Coretax`, no folder.
- Popup "Kembalikan semua setelan ke bawaan" (with confirmation) clears settings and Batch records, keeps the folder ("Ganti folder" is separate).
- Every stored value carries `v: 1` for migrations.

## 10. Interrupted Batches

Source: [What happens to an interrupted Batch](issues/11-what-happens-to-an-interrupted-batch.md).

- Reload, navigation, closing the tab or browser ends the Batch in place; nothing continues in the background; written files stay. A `beforeunload` guard is set while a Batch runs.
- Any interrupted Batch (cut, expired session, "Hentikan", page never settled, paused then stopped) is **resumable**: opening the same Document List offers "Lanjutkan Batch sebelumnya (X dari Y)" beside "Mulai baru".
- **Guard**: offered only if page address, the list request's `Filters`/sort/`Rows`, and `TotalRecords` all match the record; otherwise only "Mulai baru" with the reason.
- Resume: rewind to page 1, next up to the recorded page, continue after the last finished row; same subfolder; counts, failure list and saved `FileName`s carried on. The Document in flight at the cut is fetched again (duplicate rule covers it).
- **Batch record** in `storage.local`, one per Document List: key, scope, guard values, last finished (page, row), subfolder, counts, failures, saved `FileName`s. Deleted when the Batch finishes, on "Mulai baru", or after 7 days: the age is checked when a record is read, and the service worker also sweeps stale records in the background on install/update and on browser start. A finished Batch is not resumable; "Coba lagi yang gagal" lives only while its report card is open, and when the Batch has a record (it stopped), the retry's counts, failures and saved `FileName`s go into it, so a later resume does not bring back fixed failures.

## 11. Injected UI and popup

Source: [What the injected UI looks like](issues/07-what-the-injected-ui-looks-like.md) (variant A of [the prototype](prototypes/PROTOTYPE-injected-ui.html)).

- **Batch button** "⬇ Unduh semua PDF" in each Document List's toolbar, beside Coretax's export icons. During a Batch it shows the count ("⏳ 12/37"); other Batch buttons on the page are disabled. With a resumable record it offers "Lanjutkan…" / "Mulai baru" (§10).
- **Popover** on click: scope ("Semua hasil filter" / "Halaman ini saja"), one-line summary of naming and folder, link to settings, "Mulai" / "Batal".
- **Card** (bottom-right) during a Batch: "X dari Y baris", page, progress bar, current file, counts (tersimpan, gagal, tanpa dokumen, duplikat), "Jangan ubah filter atau halaman selama Batch berjalan", "Hentikan". States also: "Akses folder diperlukan", fallback permission request, pause after 5 failures.
- **End report** in the card: finished or stopped (reason), saved count and where, rows processed, no-document and duplicate counts, `TotalRecords` mismatch warning, failure list (page, row, the server's `FileName` when a response arrived, the PDF button's number only when the row has more than one, and the reason), "Coba lagi yang gagal", "Buka folder" (Downloads route only: no API opens a picked folder in the file manager), "Tutup". On an unrecognised shape: "Salin info untuk laporan" copies only extension version, page path without query, envelope field names (not values) and table column count.
- No table lock.
- **Popup**: Document Lists found on the active tab (or "tidak ditemukan" with a suggestion to report on GitHub if the page clearly has PDF buttons), whether a Batch runs, or "Batch sebelumnya bisa dilanjutkan (X dari Y)" with a hint to use the list's Batch button when a list has a resumable record (§10), folder and access state with "Ganti folder"/"Izinkan akses folder" (opening the folder page), per-list naming for the active list, subfolder format, fallback parent folder, reset, and the footer disclaimer (§12).

## 12. Permissions and privacy

Source: [What permissions and privacy the extension states](issues/13-what-permissions-and-privacy-the-extension-states.md).

- `host_permissions`: `https://coretaxdjp.pajak.go.id/*` only. `permissions`: `storage`. `optional_permissions`: `downloads`, `offscreen` (fallback only). `web_accessible_resources`: the catcher, matched to the Coretax origin only. Nothing else.
- The catcher reads only: during a Batch, Document responses, `TotalRecords`, the list request body (`Filters`, sort, `Rows`) and, in "per kolom", the cells of the row being downloaded; while a Batch record exists for the list, `TotalRecords` and the list request body for the resume guard. In addition, on every Coretax page it keeps the latest `TotalRecords` and list request parameters (`Filters`, sort, `Rows`) of each list **in page memory only**, so a Batch started without a fresh list response knows its total; this is never stored and gone when the page closes (decided 2026-12-11 during ticket 21). Outside a Batch, the only row data read is the popup's naming preview: on request, the content script reads the header texts and the first row's cells of the active tab's Document Lists from the page and hands them to the popup, which shows the preview and stores nothing of it. Never tokens, cookies or headers. The extension makes no network request of its own.
- `PRIVACY.md` (Indonesian, also in the README and store listing) states the above, what is stored and for how long, that it stays on the device (settings may travel with browser sync), no analytics, no server, and that removing the extension removes its data while saved PDFs stay.
- Disclaimer everywhere (store, README, popup footer): "Extension ini tidak dibuat, tidak berafiliasi dengan, dan tidak didukung oleh Direktorat Jenderal Pajak." Own icon; no DJP or Coretax logo.

## 13. Testing

Source: [How the extension is tested](issues/15-how-the-extension-is-tested.md).

- **Unit** (Vitest + `WxtVitest`, fake browser): envelope parsing and shape check; §3 rule on eBupot-like and e-Faktur-like table HTML; naming (§8); key derivation; resume guard; pace rules with fake timers; session-expiry signals; settings migration. Fixtures hand-made and fictional; never commit a real Coretax response.
- **End-to-end** (Playwright, built extension): a local Coretax replica (eBupot-like and e-Faktur-like) with a fake backend reproducing paging, the post-download reload, the false empty first load, slow/error/empty/401 responses and the synthetic-click save. All requests to `https://coretaxdjp.pajak.go.id/**` are routed to the replica. A test-only build seeds the picked folder with an OPFS directory; the fallback is checked via Playwright's download folder.
- **CI** (GitHub Actions): typecheck, unit, build, end-to-end on every push and PR.
- **Manual release checklist** on the live portal (maintainer's own account, downloads only), recorded in release notes: eBupot one-page Batch; e-Faktur Pajak Keluaran all-filtered over ≥ 2 pages and current-page; Pajak Masukan; "per kolom" once; stop then resume; **session expiry mid-Batch** (record Coretax's behaviour); Chrome folder pick, grant, restart, still granted; Brave without the flag: fallback and its permission request; file count equals `TotalRecords`.

## 14. Release

Source: [Where the extension is published](issues/17-where-the-extension-is-published.md), research [how-the-extension-is-distributed](research/how-the-extension-is-distributed.md).

- v0.x: zip on GitHub Releases for "Load unpacked" (README explains Developer mode must stay on and updates are manual).
- v1.0: Chrome Web Store under the maintainer's account (serves Chrome, Brave, Edge). Edge Add-ons deferred.
- Name "Unduh PDF Massal untuk Coretax". Store build unminified, listing links the matching tag. Declared data: personally identifiable information, financial information, website content, with the single-purpose/no-sale/no-transfer certifications. Reviewer notes: no test account possible (real taxpayer login + OTP); a replica demo video, steps to run the end-to-end tests, source link.
- Before the first public release (v0.x included) the maintainer reads Coretax/DJP terms on automation and third-party tools; if forbidden, publishing is held.

## 15. Build tickets

In `issues/`, from 18, each `Status: ready-for-agent`, in dependency order:

1. [Scaffold the extension, tests and Coretax replica](issues/18-scaffold-the-extension-tests-and-coretax-replica.md)
2. [Show a Batch button on every Document List](issues/19-show-a-batch-button-on-every-document-list.md)
3. [Save the current page into a picked folder](issues/20-save-the-current-page-into-a-picked-folder.md)
4. [Walk every page of the filtered list](issues/21-walk-every-page-of-the-filtered-list.md)
5. [Handle time limits, failures and expired sessions](issues/22-handle-time-limits-failures-and-expired-sessions.md)
6. [Fall back to Downloads where there is no folder picker](issues/23-fall-back-to-downloads-where-there-is-no-folder-picker.md)
7. [Name files by columns and edit settings in the popup](issues/24-name-files-by-columns-and-edit-settings-in-the-popup.md)
8. [Resume an interrupted Batch](issues/25-resume-an-interrupted-batch.md)
9. [Prepare the first release](issues/26-prepare-the-first-release.md)
