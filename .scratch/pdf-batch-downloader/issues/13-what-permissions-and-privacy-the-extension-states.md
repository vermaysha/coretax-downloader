# What permissions and privacy the extension states

Type: grilling
Status: resolved

## Question

List the final manifest permissions (host permission for Coretax; `downloads` and `offscreen` only for the fallback; any for the folder route) and the install warnings they cause. Write down what the public privacy statement says: the extension patches `XMLHttpRequest` on Coretax pages and, only during a Batch, reads file-download responses, the `TotalRecords` count, and the row cell text when naming by columns; nothing leaves the browser; no analytics. Decide whether to ask for the Coretax host permission at install or on demand.

Note from [What happens to an interrupted Batch](11-what-happens-to-an-interrupted-batch.md): the main-world hook also reads the body of the page's own list request (`Filters`, sort, `Rows`) to guard resuming, and a Batch record holding saved `FileName`s stays in `storage.local` for up to 7 days; the privacy statement must say so.

## Answer

Resolved 2026-12-11 by grilling with the human ("Semua sudah OK"). Facts from the Chrome extension docs (via Context7):
- Most permissions can be optional, including `downloads` and `offscreen`; the exceptions are debugger, declarativeNetRequest, devtools, geolocation, mdns, proxy and tts. Host permissions can also be optional.
- A host permission warns at install. `downloads` warns "Manage your downloads". `storage` does not warn.

1. **Coretax host permission at install.**
   - `host_permissions: ["https://coretaxdjp.pajak.go.id/*"]` and nothing else.
   - The content script that injects the catcher is declared in the manifest at `document_start`, because the hook must be in place before Coretax's first request.
   - The install warning reads roughly "Read and change your data on coretaxdjp.pajak.go.id".
   - The `web_accessible_resources` entry for the main-world script is limited to that origin.
2. **`downloads` and `offscreen` are optional permissions**, requested only on the fallback route. On a browser without the folder picker (Brave by default), the first Batch's card says "Browser ini tidak mendukung pilih folder; izinkan extension menyimpan lewat Downloads". A click there calls `permissions.request`. Chrome and Edge users never see the downloads warning.
3. **Required permissions: `storage` only** (no warning). None of `tabs`, `scripting`, `activeTab`, `unlimitedStorage`, or any other site. The popup finds the active tab with `tabs.query` and messages its content script; the Coretax host permission covers that. Batch records of a few hundred KB fit well inside 10 MB.
4. **What the catcher reads.** The `XMLHttpRequest` patch is installed on every Coretax page but reads nothing except:
   - **during a Batch:** responses that declare themselves a file download (PDF bytes and `FileName`), `TotalRecords` from list responses, the body of the page's list request (`Filters`, sort, `Rows`), and, in by-columns naming, the cell text of the row being downloaded;
   - **while a Batch record exists for that Document List:** `TotalRecords` and the list request body, only to check whether "Lanjutkan" can be offered.

   It never reads tokens, cookies or headers, and the extension makes no network request of its own.
5. **Privacy statement.** In Indonesian, in `PRIVACY.md`, the README and the store listing. It states:
   - what is read and when (point 4);
   - what is stored: settings, Batch records for at most 7 days, and the picked folder;
   - that all of it stays on the device, except that settings travel with the browser's own account sync when the user has it on;
   - no analytics, no server of the extension's own, and no network requests besides Coretax's own;
   - that removing the extension removes its data, while saved PDFs stay where they are.

- 2026-12-11, amended with the human during the build (ticket 21): the catcher also keeps each list's latest `TotalRecords` and list request parameters in page memory outside a Batch, never stored, so a Batch started on page 1 knows its total. `PRIVACY.md` must say so. Rejected: forcing a list reload at Batch start.
