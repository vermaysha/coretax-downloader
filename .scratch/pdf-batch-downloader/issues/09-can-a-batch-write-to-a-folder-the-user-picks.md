# Can a Batch write to a folder the user picks

Type: research
Status: resolved

## Question

Can a Chromium MV3 extension save every Document of a Batch through the File System Access API: the user picks a folder once (`showDirectoryPicker`), and the extension writes each PDF into it with no per-file dialog, whatever Chrome's "Ask where to save each file before downloading" setting says, and in any folder, not only inside Downloads? The human chose this route on 2026-12-11 after the per-file Save As dialog appeared in [Can the extension save a caught Document](08-can-the-extension-save-a-caught-document.md); the research decides whether it holds.

Answer from primary sources (developer.chrome.com, the WICG File System Access spec, Chromium source or bug tracker, wxt.dev):

- From which extension contexts the picker can be shown and handles used: a content script on the page (isolated world), the page's main world, the extension popup (which closes when it loses focus), a side panel, an extension tab, an offscreen document. User-activation requirements in each.
- Whether writing through a handle is affected by "Ask where to save each file" or by Chrome's download prompts at all, and whether written files appear in Chrome's download list.
- Persistence: can a directory handle be stored (IndexedDB) and reused across browser restarts, and what the user must do each time (`requestPermission` with a gesture, Chrome's persistent "Allow on every visit" permission, and from which Chrome version).
- How a handle held in one context gets bytes from another: handles are structured-cloneable, but extension messaging is JSON; which contexts can share a handle (same origin IndexedDB, postMessage), and where the writes should therefore happen.
- Restrictions: blocked folders (system folders, the whole home directory, Downloads root?), file-name rules, creating subfolders, behaviour on name collisions (no automatic `(1)`), and any size or rate limits.
- Whether Chrome Web Store review or the extension's permission warnings change with this API.

## Answer

Resolved 2026-12-11 by research; details and sources in [can-a-batch-write-to-a-folder-the-user-picks](../research/can-a-batch-write-to-a-folder-the-user-picks.md).

**The route holds.**
- **No per-file prompt.** Writing through a picked folder is not a download, so "Ask where to save each file", the multiple-downloads prompt and the `downloads` permission all play no part. Each file goes through a `.crswap` swap file and gets a Safe Browsing check and quarantine mark on `close()`.
- **Allowed folders.** Any folder works except the home, Desktop, Documents and Downloads folders themselves (their subfolders are fine) and system/config folders.
- **Where the picker runs.** It needs a click in the calling frame and an origin equal to the top-level origin:
  - works in the popup and side panel (Chrome 143+, no extra "edit files" prompt) and in an extension tab;
  - not in the service worker, the offscreen document, or an extension iframe in the page;
  - from the content script it would work, but the grant and the stored handle would belong to Coretax's origin, so Coretax's own scripts could use them.
- **Collisions.** No automatic ` (2)`: `getFileHandle(name, {create: true})` plus `createWritable()` overwrites, so the extension must probe for a free name.
- **After a restart.** The handle survives in IndexedDB but the permission does not. `requestPermission()` then needs a click in an extension page. "Allow on every visit" (Chrome 122+) may make this permanent, but that is unverified for extension origins.
- **Moving data.** Messaging is JSON (64 MiB cap), so the base64 string travels, not the handle. All extension pages share one origin and IndexedDB.

**Recommended architecture.**

1. The popup's "Pilih folder" calls `showDirectoryPicker({mode: 'readwrite'})` and stores the handle in the extension's IndexedDB.
2. The content script sends each Document's base64 and name to the service worker with `runtime.sendMessage`.
3. The writer creates the Batch subfolder, probes for a free name, and writes. The writer is the service worker if Chromium allows handles there, else an offscreen document.
4. At Batch start the writer checks `queryPermission`. If it is not granted, the card asks the user to click "Izinkan akses folder" in the popup.

**Cost to the user.** Pick a folder once, then one click per browser restart, and never a Save As dialog.

**Consequences.** [Ticket 06](06-how-documents-are-named.md) point 4 becomes "a folder the user picks", and point 8 and the warning modal in [ticket 07](07-what-the-injected-ui-looks-like.md) go. Minimum Chrome is 143; avoid 157 on Windows, where the picker is broken.

**Still needs the live prototype:** the popup picker; a write from the service worker or offscreen document after the popup closes, with "Ask where to save" on; what happens after a restart and whether "Allow on every visit" is offered; how long the grant lasts; the collision probe; write timing.
