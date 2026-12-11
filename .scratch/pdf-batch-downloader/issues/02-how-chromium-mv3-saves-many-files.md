# How Chromium MV3 saves many files

Type: research
Status: resolved

## Question

What do the official Chrome extension docs say about saving hundreds of files from an MV3 extension? Specifically: saving into a subfolder of Downloads with `chrome.downloads`, filename conflicts, the 'download multiple files' prompt, saving bytes the extension already holds (blob or data URL) from a service worker versus a content script, service-worker lifetime during a long run, and any documented limits. Also note what WXT adds or constrains here.

## Answer

Full findings with sources: [research/how-chromium-mv3-saves-many-files.md](../research/how-chromium-mv3-saves-many-files.md). "(source)" means Chromium source only, not a documented contract.

- **Subfolder**: `downloads.download({url, filename: 'Folder/x.pdf'})` saves under Downloads and creates the folder. Relative paths only; no `..`; `%` becomes `_`; components may not start with `.` or end with space or `.` (source). Only callable from the service worker (or extension pages), never from a content script or offscreen document.
- **Collisions**: `conflictAction` is `uniquify` (default, `name (1).pdf`, counter stops at 100 (source)), `overwrite`, or `prompt`.
- **Multi-download prompt**: extension API downloads skip it (source). Page-initiated downloads, including the site's own button or an `<a download>` click from a content script, hit it from the second file; once allowed, the user is re-asked every 50 files (source).
- **Holding bytes**: `downloads.download` needs a URL. `URL.createObjectURL` is not exposed in service workers (File API spec). Documented route: offscreen document with reason `BLOBS` mints the blob URL, the service worker downloads it. One offscreen document per extension; it must stay open until the download finishes. A `data:` URL built in the worker is the alternative, but neither its acceptance nor its size limit is documented. Messaging is JSON, 64 MiB per message, so bytes sent between contexts must be encoded.
- **No bytes needed** if the PDF is reachable by a plain GET/POST: `downloads.download` sends the site's cookies and accepts `method`, `body`, `headers`.
- **Worker lifetime**: killed after 30 s idle, or when one event runs over 5 min, or a fetch takes over 30 s to respond. Events and extension API calls reset the timer (Chrome 110+), so an active Batch stays alive, but globals are lost on termination: keep Batch state in `storage` and register listeners at top level.
- **Page-started downloads**: observable through `onCreated`/`onChanged`; the only way to rename or move one is `onDeterminingFilename` (one listener per extension, sees every download in the browser, 15 s timeout (source)). Nothing renames a finished file.
- **Limits**: no documented rate or count limit on `downloads.download`.
- **Risks for either approach**: the user setting "Ask where to save each file before downloading" shows a dialog per file, extension downloads included (source); another extension's `onDeterminingFilename` listener can override our filenames.
- **WXT**: `browser.downloads` typed from `@types/chrome`; permissions are added by hand in `wxt.config.ts` (`downloads` warns "Manage your downloads", `offscreen` has no warning); no offscreen entrypoint type, use an unlisted page `entrypoints/offscreen.html`; `defineBackground` `main` cannot be async.
- **Unverified, needs a prototype**: blob URL from offscreen document through `downloads.download` end to end; blob URLs minted in a content script; `data:` URLs (acceptance and size limit).
