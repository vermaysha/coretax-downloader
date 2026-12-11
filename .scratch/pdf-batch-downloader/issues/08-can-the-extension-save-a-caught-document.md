# Can the extension save a caught Document

Type: prototype
Status: resolved
Blocked by: 09

## Question

Does the chain decided in [How a Document is fetched](03-how-a-document-is-fetched.md) work end to end on the live portal? Build the smallest throwaway WXT extension that, on one eBupot row and one e-Faktur row:

- catches the download response in the page's main world after a synthetic click on the PDF button,
- gets the PDF bytes to the extension,
- saves the file into a chosen subfolder of Downloads with a chosen name, with no "download multiple files" prompt,
- holds back the page's own save so the file lands once,
- then repeats for about ten rows in a row to see whether anything prompts, stalls, or duplicates.

Also, on e-Faktur, download one Document from page 2 and note whether the list reload that follows stays on page 2 or jumps back to page 1 ([How a Batch finds every Document](05-how-a-batch-finds-every-document.md) assumes it stays).

Report which link, if any, fails, and the route that worked (offscreen document with a blob URL, a data URL, or something else). Needs the human to log in and pick the account; click only PDF buttons.

## Comments

- 2026-12-11, prototype built: [PROTOTYPE-save-chain](../prototypes/PROTOTYPE-save-chain/) (WXT 0.21.5; build output in `.output/chrome-mv3`). A content script at `document_start` injects `catcher.js` into the main world with `injectScript`. While armed, the catcher forwards `IsDownloadFile` envelopes and `TotalRecords`, and holds back the page's blob save at `a.click`, `dispatchEvent(click)` or `window.open`, reporting which hook fired. A test panel (bottom-left, prototype only) clicks PDF buttons in sequence and hands the base64 to the service worker, which saves through either an offscreen-document blob URL or a data URL, into `Downloads/Coretax-PROTOTYPE/<timestamp>/`. The service worker also counts downloads not started by the extension during a test, to catch any page save that slipped through. Waiting for the human to load it unpacked and log in.
- 2026-12-11, first run by the human, on an e-Faktur list (`TotalRecords=51`), offscreen route, 1 row (the button was pressed twice, so two runs overlapped):
  - The catch works: the main-world `XMLHttpRequest` patch got the envelope (145 KB of base64) 326 ms after the click.
  - The extension's save works: the offscreen-document blob URL was accepted by `downloads.download` from the service worker and completed into the chosen subfolder, with no prompt. This settles the link the research marked unverified.
  - The page's own save was held back. The page saves by dispatching a synthetic `click` event on a blob anchor (`dispatchEvent`), not `a.click()` or `window.open`; the `dispatchEvent` hook caught it every time.
  - The "downloads not started by the extension" counter reported 2, but both had URL `blob:chrome-extension://<this extension>`, i.e. they were the extension's own downloads: `byExtensionId` was absent on them in `onCreated`. So no page download slipped through. The detector now excludes the extension's own blob and data URLs; the spec must not rely on `byExtensionId`.
  - Timing: about 2.4 to 3.9 s from bytes to completed download, plus 2.1 to 2.7 s for e-Faktur's list reload to settle.
  - The first attempt ran before the list had rendered (page number `?`, no rows): the false-empty state again.
  - Still to run: ten rows in a row, one Document from page 2, one eBupot run, and the data URL route. The prototype now refuses overlapping runs and logs where save time goes.
- 2026-12-11, second run (10 rows, Pajak Keluaran page 1, driven through the panel) was stopped by the human: Chrome opened a Save As dialog for every PDF because "Ask where to save each file before downloading" was on in their Chrome. This confirms the research finding that the setting applies to extension downloads too, and that a Batch cannot run unattended with it on; the one-time warning decided in [What the injected UI looks like](07-what-the-injected-ui-looks-like.md) is necessary, not optional. It also means the save times from the first run (2.4 to 3.9 s) probably include the human answering the dialog, so they are not usable as pace data. The ten-row, page 2, eBupot and data-URL runs are still to do with the setting off.
- 2026-12-11, the human chose to save through a folder picked once with the File System Access API instead of `chrome.downloads`, so the user never has to turn off "Ask where to save each file" (see [Can a Batch write to a folder the user picks](09-can-a-batch-write-to-a-folder-the-user-picks.md)). Already proven here and unaffected: catching the envelope in the main world, and holding back the page's save at `dispatchEvent`. Waiting on that research, then this prototype gains a third save route to test; the remaining runs (ten rows, page 2, eBupot) are done with that route.
- 2026-12-11, folder-picker route, first try: the popup's "Pilih folder" failed with `TypeError: window.showDirectoryPicker is not a function`. The human's browser is Brave 158 (Chromium 158; `navigator.brave` present), and `showDirectoryPicker` and `showSaveFilePicker` are undefined in its pages too. Brave ships without the File System Access API turned on (it sits behind a flag in `brave://flags`; flag name not verified here). The research covered Chrome only. Brave is one of the browsers the map targets, so the save route needs a decision for browsers without the API.
- 2026-12-11, decided with the human: the extension detects whether the folder picker exists. Where it does (Chrome, Edge), a Batch writes into the folder the user picked; where it does not (Brave by default, any other browser without it), it falls back to `chrome.downloads` into `Downloads/Coretax/...` with the one-time "Ask where to save" warning. Rejected: asking Brave users to turn on a flag, and dropping Brave.
- 2026-12-11, the human turned the API on in Brave for testing. The picker then opened from the popup, and the popup stayed open through the OS dialog. Picking the folder the human first chose was refused with Chrome's "can't open this folder because it contains system files" (one of the blocked folders the research listed: home, Desktop, Documents or Downloads themselves). A second click while the dialog was open gave `NotAllowedError: File picker already active`, and cancelling gave `AbortError`. The UI must explain the blocked-folder case and ignore repeat clicks.
- 2026-12-11, folder route, runs by the human (Brave 158 with the API flag on), route `fsa-sw`, e-Faktur page 1: the catch and the hold-back worked again (response in about 0.4 s, page save held at `dispatchEvent`). The first write failed with "no folder picked" (picked afterwards). The second found the stored handle in the service worker, but `queryPermission` there returned `prompt`, so nothing was written. So the grant given in the popup did not carry over to the service worker once the popup had closed. This is the research's open question "how long the grant lasts when no extension page is open": in this run, not past the popup closing. Next try: keep an extension document open (the offscreen document) while granting, then write from it.
- 2026-12-11, folder route with the grant page kept open as an extension tab (Brave 158, API flag on), driven through the panel, route `fsa-sw` (the service worker writes through the stored handle; the offscreen route was not needed):
  - e-Faktur Pajak Keluaran, page 1: 1 row, then 10 rows in a row: 11 of 11 written into `<picked folder>/<Batch subfolder>/` under the server `FileName`, no dialog of any kind, 0 downloads seen in the browser's download list. Write time 91 ms to 5.6 s (median about 0.4 s; the slow ones plausibly the Safe Browsing check on close). Response 0.3 to 0.6 s, once 2.3 s. List reload after each download settled in 0.7 to 2.6 s.
  - e-Faktur page 2: 1 row written; the list reload after the download stayed on page 2 (`2>2`). The assumption in [How a Batch finds every Document](05-how-a-batch-finds-every-document.md) holds.
  - eBupot "my withholding slips": 4 of 4 written; no list reload after a download (settle about 0.7 s, all waiting for quiet).
  - Page save held at `dispatchEvent` on every one of the 16 Documents.
  - Before the grant was renewed in that tab, `queryPermission` in the service worker returned `prompt` and the write was refused with a clear error, which is the state a Batch must detect at its start.
- 2026-12-11, control run: after the human closed the grant tab, one more eBupot row was written by the service worker without error. So, unlike the popup grant earlier, this grant outlived the extension page that requested it. Why is not yet known: what the human chose in Brave's permission prompt when granting from the tab (for example a persistent "every visit" option), and how long it lasts (minutes, until restart, permanently).

## Answer

Resolved 2026-12-11 with the human, on the live portal, in Brave 158. The prototype is [PROTOTYPE-save-chain](../prototypes/PROTOTYPE-save-chain/) and stays in `prototypes/` as the primary source (no git repo, so no throwaway branch). The comments above hold every run.

**The chain works end to end.**

1. **Catch.** A script injected into the page's main world (`injectScript` from a `document_start` content script) patches `XMLHttpRequest.prototype.send` and reads the shared envelope on `loadend`. 17 of 17 Documents were caught, in eBupot and e-Faktur, in about 0.3 to 0.6 s after the click.
2. **Hold back the page's save.** Coretax saves by dispatching a synthetic `click` on a `blob:` anchor. A `dispatchEvent` hook, active only while a Batch runs, held it back on every Document; no page download got through. Keep the `a.click` and `window.open` hooks as well; they never fired.
3. **Save: a folder the user picks (File System Access), written by the service worker.** The directory handle lives in the extension's IndexedDB. The service worker writes each PDF into `<picked folder>/<Batch subfolder>/` with no dialog of any kind and nothing in the download list; Chrome's "Ask where to save each file" does not apply. Write time was usually under 0.5 s (slowest 5.6 s). No offscreen document is needed for this route.
4. **Granting the folder must happen in an extension tab, not the popup.**
   - A grant made in the popup lapsed as soon as the popup closed: the service worker then got `prompt`.
   - The human confirmed the popup granted silently, with no prompt and no "every visit" choice, matching the research: a silent grant held only while the popup was open.
   - In an extension tab, Brave offered "Allow on every visit". With it, writes kept working after that tab was closed.
   - So the folder is picked and granted in an extension page opened as a tab from the popup.
   - At the start of every Batch the service worker checks `queryPermission`. If it is not `granted`, the card says so and offers a button that opens that tab.
5. **Fallback where the picker is missing: `chrome.downloads`.** Brave ships without the File System Access API, so `showDirectoryPicker` is undefined unless the user turns on a flag. The extension detects this and falls back to `downloads.download` with a blob URL minted in an offscreen document (`BLOBS`). That route was proven here too, into a Downloads subfolder, with the one-time "Ask where to save" warning, which the first runs showed to be necessary.
6. **Facts for other tickets.**
   - e-Faktur stays on the same page when it reloads its list after a download, so [How a Batch finds every Document](05-how-a-batch-finds-every-document.md) stands.
   - eBupot does not reload after a download.
   - `byExtensionId` in `downloads.onCreated` was absent on the extension's own downloads, so it must not be used to tell page saves from extension saves.
   - Timing per Document, from click to written with the list settled, was about 1 to 4 s on e-Faktur and about 1 s on eBupot. This is input for the pace decision.

**Changes this makes to resolved tickets.**

- [How Documents are named](06-how-documents-are-named.md): point 4 becomes a folder the user picks, falling back to `Downloads/Coretax` only without the API; point 8's warning applies only on the fallback.
- [What the injected UI looks like](07-what-the-injected-ui-looks-like.md): picking and granting the folder moves from the popup itself to an extension tab opened from it; the warning modal appears only on the fallback; the card gains the "folder access needed" state.
