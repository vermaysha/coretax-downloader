# Can a Batch write to a folder the user picks

Research for [ticket 09](../issues/09-can-a-batch-write-to-a-folder-the-user-picks.md). Read on 2026-12-11. Builds on [How Chromium MV3 saves many files](how-chromium-mv3-saves-many-files.md) and does not repeat it.

Only primary sources are used: developer.chrome.com, the WICG File System Access spec, the WHATWG File System spec, Chromium source (`main`, read through the official GitHub mirror), Chromium commit messages and the Chromium issue tracker, and wxt.dev. Source code describes how Chromium behaves today; it is not a documented contract and can change. Claims marked **[source]** rest on source code or commit messages alone. Claims marked **[unverified]** have no primary source behind them and need the prototype.

Source abbreviations:

- **FSA-ART**: https://developer.chrome.com/docs/capabilities/web-apis/file-system-access
- **PERSIST**: https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api
- **WICG**: https://wicg.github.io/file-system-access/
- **WHATWG**: https://fs.spec.whatwg.org/
- **HTML-UA**: https://html.spec.whatwg.org/multipage/interaction.html#tracking-user-activation
- **CS**: https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts
- **SIDE**: https://developer.chrome.com/docs/extensions/reference/api/sidePanel
- **OFF**: https://developer.chrome.com/docs/extensions/reference/api/offscreen
- **ACTION**: https://developer.chrome.com/docs/extensions/reference/api/action
- **MSG**: https://developer.chrome.com/docs/extensions/develop/concepts/messaging
- **PERM**: https://developer.chrome.com/docs/extensions/reference/permissions-list
- **WXT**: https://wxt.dev/guide/essentials/entrypoints
- **ctx.cc**: https://github.com/chromium/chromium/blob/main/chrome/browser/file_system_access/chrome_file_system_access_permission_context.cc
- **fh.cc**: https://github.com/chromium/chromium/blob/main/content/browser/file_system_access/file_system_access_file_handle_impl.cc
- **dh.cc**: https://github.com/chromium/chromium/blob/main/content/browser/file_system_access/file_system_access_directory_handle_impl.cc
- **mgr.cc**: https://github.com/chromium/chromium/blob/main/content/browser/file_system_access/file_system_access_manager_impl.cc
- **smh.cc**: https://github.com/chromium/chromium/blob/main/content/browser/file_system_access/file_system_access_safe_move_helper.cc
- **helper.cc**: https://github.com/chromium/chromium/blob/main/chrome/browser/permissions/one_time_permissions_tracker_helper.cc
- **csr.cc**: https://github.com/chromium/chromium/blob/main/components/content_settings/core/browser/content_settings_registry.cc
- **CL-ext**: commit `ecb83649e5`, "file_system_access: Auto-grant permission for extensions without request manager", https://github.com/chromium/chromium/commit/ecb83649e5 (Cr-Commit-Position 1527946, so Chrome 143 by the branch positions on https://chromiumdash.appspot.com/fetch_milestones; Bug 449897860)
- **CL-3p**: commit `01430d2a3d`, "[FSA] Block handle use in third-party contexts", https://github.com/chromium/chromium/commit/01430d2a3d (position 1708111, so Chrome 157)
- **CL-popup**: commit `32d4f02a00`, "[FSA] Run after-write checks after popup teardown", https://github.com/chromium/chromium/commit/32d4f02a00 (position 1710958, Chrome 157)
- **BUG-ext**: https://issues.chromium.org/issues/449897860 "showDirectoryPicker() crashes/fails in Chrome extensions on macOS (popup & side panel contexts)", reported on 141, fixed by CL-ext
- **BUG-old**: https://issues.chromium.org/issues/40240444 "showDirectoryPicker fails in extensions" (2022, Windows, Chrome 105)
- **BUG-win**: https://issues.chromium.org/issues/582407452 "showDirectoryPicker() rejects with AbortError after a folder is chosen on Windows; Edge works" (found in 157; merge labels Merged-158, Merged-159)

## Summary

Yes, with caveats. A folder handle from `showDirectoryPicker({mode: 'readwrite'})` lets the extension create a subfolder and write any number of files with no per-file dialog. These writes are not downloads, so "Ask where to save each file" never applies, and they can land anywhere the user may pick, except a few blocked folders: the home, Desktop, Documents and Downloads folders themselves (their subfolders are fine) and system folders. The picker needs a user click in the same frame that calls it. The permission belongs to the origin of the document that called the picker. Called from an extension page, the grant goes to `chrome-extension://<id>`, and since Chrome 143 popups and side panels skip the "let site edit files" prompt. Called from the content script, it goes to the Coretax site, which then also holds the folder handle. After a browser restart, the stored handle needs `requestPermission()` again, from a click in an extension page. The "Allow on every visit" choice (Chrome 122+) may remove even that, but whether it works for an extension origin is unverified. Extension messaging is JSON, so the handle never travels. The base64 string from the catcher travels instead, and the writer runs in an extension-origin context that loads the handle from IndexedDB.

## 1. Where the picker can be shown

The spec gates every picker on three checks: the caller's origin is not opaque, the caller's origin is the same origin as the top-level origin, and the global has transient activation. If any check fails, the call throws `SecurityError` ("To verify that an environment is allowed to show a file picker", WICG §3.1). `showDirectoryPicker` is defined only on `Window`, in a secure context (WICG IDL). It does not exist in workers.

| Context | Picker? | Notes |
|---|---|---|
| Service worker | No | Not a `Window` (WICG IDL). Chromium also refuses permission requests without a tab: "Requested from a worker, or a no longer existing tab" returns `kInvalidFrame` (ctx.cc `RequestPermissionImpl`) **[source]**. |
| Offscreen document | No in practice | It is a `Window`, but it "can't be focused" (OFF), so nothing in it can receive a click and it never has transient activation. It can still *use* a handle whose permission is already granted (§4). |
| Popup | Yes, Chrome 143+ | Before 143, on macOS the popup either reported "can't open this folder because it contains system files" for Documents, or returned "The user aborted a request" after the user clicked OK (BUG-ext). The fix: "Extension popup WebContents lack a FileSystemAccessPermissionRequestManager, causing RequestPermission() to return kRequestAborted after file/folder selection. This CL auto-grants permission for chrome-extension:// origins when no manager is present" (CL-ext). The code comment reads "Extension contexts (popup, side panel) may not have a permission request manager attached … we can auto-grant the permission for extensions without showing an additional prompt" (ctx.cc) **[source]**. Whether the popup stays open while the OS dialog has focus is **[unverified]**; BUG-ext's report shows the popup still alive to receive the result. CL-popup (Chrome 157) makes the Safe Browsing check fail closed if the popup closes *during a write*, so the popup should not be the writer. |
| Side panel | Yes, Chrome 143+ | Same auto-grant path as the popup (ctx.cc comment, CL-ext). BUG-ext reported a crash in the side panel on macOS 141; CL-ext is listed as its fix. Opening the panel needs a user action (`sidePanel.open()`, Chrome 116+: "This may only be called in response to a user action", SIDE). |
| Extension tab (unlisted page, `chrome-extension://<id>/x.html`) | Yes | A normal tab, so it has a permission request manager and shows Chrome's normal prompts (the "edit files" prompt after a readwrite pick, and the restore prompt later) **[source]** (inferred from ctx.cc: the auto-grant applies only when there is no request manager). WXT builds such a page from an unlisted HTML entrypoint, opened with `browser.runtime.getURL('/name.html')` (WXT). |
| Extension iframe inside the Coretax page | No | Its origin (`chrome-extension://`) differs from the top-level origin (Coretax), so the spec throws `SecurityError` (WICG §3.1). Since Chrome 157, Chromium also refuses permission requests and denies write access to handles in third-party contexts, including handles that arrive through `postMessage` or IndexedDB (CL-3p) **[source]**. |
| Content script (isolated world) on the Coretax page | Yes **[unverified]** | Isolated worlds separate JS variables only: "none of these (web page, content scripts, and any running extensions) can access the context and variables of the others" (CS). Transient activation belongs to the `Window`, not to a JS world (HTML-UA), so a click on the injected Batch button should satisfy it. CS does not say which origin a content script's web APIs use. Chromium attributes the picker, the grant and IndexedDB to the frame's origin (Coretax) **[unverified]**, so the stored handle would sit in Coretax's IndexedDB, where Coretax's own scripts could also read it. The Document List must also be in the top frame: a cross-origin iframe fails the same-origin check (WICG §3.1). |
| Page main world | Yes, but pointless | Same origin as the content script; the page's own scripts can see everything there. |

User activation, everywhere: the picker needs transient activation in the calling frame (WICG §3.1). FSA-ART says the same: "Must be handling a user gesture to show a file picker." A click in the Coretax page does not give activation to the popup, an offscreen document or the service worker, because activation is tracked per `Window` (HTML-UA). Extension messages carry no gesture.

## 2. Are these writes downloads?

No. Nothing in the File System Access write path is a download:

- The writer creates a sibling swap file `<name>.crswap` in the same folder, writes into it, and on `close()` moves it over the target (fh.cc `CreateWritable…`: `url().CreateSibling(...)` with `.crswap`) **[source]**. The spec says "Changes are not written to disk until the stream is closed" (FSA-ART).
- On close, Chromium hashes the swap file and runs Safe Browsing "after-write checks", then marks the file with the OS quarantine or Mark-of-the-Web (smh.cc `DoAfterWriteCheck`, `RequireQuarantine`). A blocked file fails with "Blocked by Safe Browsing." **[source]**
- The "Ask where to save each file" preference is read in the download target determiner (`NeedsConfirmation`, see [ticket 02 research](how-chromium-mv3-saves-many-files.md) §a). The FSA write path never goes through that code (`content/browser/file_system_access/`) and never creates a download item. So that setting, the "download multiple files" limiter and the download shelf/bubble all play no part **[source]** (inferred: no download code is called anywhere in fh.cc or smh.cc). That written files stay out of `chrome://downloads` is **[unverified]** by any doc; the prototype should confirm it.
- The `downloads` permission is therefore not needed for this route; it carries the warning "Manage your downloads" (PERM).

## 3. Persistence across restarts

- A handle can be stored in IndexedDB (handles are `Serializable`, WHATWG/WICG IDL) and read back later. FSA-ART: "you can save a file or directory handle to IndexedDB", but "permissions are not always persisted between sessions", so check `queryPermission()` and, if it is not `granted`, call `requestPermission()`.
- `requestPermission()` needs transient activation whenever it would prompt, and only a `Window` may call it: "If global is not a Window, then throw a "SecurityError" … If global does not have transient activation, then throw a "SecurityError"" (WICG §2.2).
- Since **Chrome 122**, a three-way prompt appears when a stored handle is re-requested: "Allow this time", "Allow on every visit", "Don't allow". "Allow on every visit" gives "indefinite access unless access is revoked" (PERSIST). In code, choosing it sets the content setting `FILE_SYSTEM_ACCESS_EXTENDED_PERMISSION` for the origin. After that, `requestPermission()` is answered by `CanAutoGrantViaPersistentPermission` *before* any user-activation check, and `queryPermission()` already reports `granted` (ctx.cc `RequestPermissionImpl`; commit `6e5ed24c41`) **[source]**.
- Without it, access "lasts until you close the last tab of the origin", and it is also revoked once the origin's tabs have stayed in the background for a long time (PERSIST; ctx.cc `OnLastPageFromOriginClosed`, `OnAllTabsInBackgroundTimerExpired`).
- **Extension origin specifics [unverified]:**
  - In the popup or side panel, Chromium takes the auto-grant branch (CL-ext) instead of showing the restore prompt. So after a restart, one click on a "grant again" button in the popup should re-grant silently, but "Allow on every visit" can never be offered there **[source]**.
  - In an extension *tab*, the normal restore prompt should appear. Whether it offers "Allow on every visit" for a `chrome-extension://` origin is open: the setting is registered with no scheme allowlist and is limited to secure origins (csr.cc) **[source]**, but no doc says so.
  - Revocation is driven by per-page trackers attached to web contents (helper.cc). Whether popups, side panels and offscreen documents count as "pages of the origin" is **[unverified]**. So is whether the extension-origin grant survives the popup closing while an offscreen document stays open.

## 4. Moving bytes and handles between contexts

- Extension messaging is JSON in Chrome, with a 64 MiB message cap (MSG). A `FileSystemHandle` cannot travel through `runtime.sendMessage`. A base64 string can, and the catcher already produces one (the Coretax envelope `Content`).
- Handles may be posted only to same-origin destinations: "Attempts to send a handle to a cross-origin destination will result in a messageerror event" (WICG §5.3). Same-origin documents can share a handle through IndexedDB or `postMessage`/`BroadcastChannel` (FSA-ART: "call postMessage() to send them between the same top-level origin").
- All extension pages (popup, side panel, extension tab, offscreen document) share the `chrome-extension://<id>` origin, and therefore its IndexedDB. The popup stores the handle; another of these pages loads it. Grants are kept per origin and path, not per document (ctx.cc `active_permissions_map_` keyed by origin). So a document that loads the handle while the origin holds an active grant can write without asking **[source]**. That this holds for the offscreen document in practice is **[unverified]**.
- Writing needs no user activation once the permission is `granted`: activation is required only to prompt (WICG §2.2). An offscreen document can therefore write.
- The service worker can, by the spec, write too: `FileSystemDirectoryHandle`, `FileSystemFileHandle.createWritable()` and `FileSystemWritableFileStream` are `[Exposed=(Window,Worker)]` (WHATWG IDL), and service workers have IndexedDB. Whether Chromium actually binds non-sandboxed handles for service workers is **[unverified]**. If it does, the offscreen document can go.
- The offscreen API has no reason value for file writing. The closest is `BLOBS` (OFF). Whether the Web Store accepts that justification is **[unverified]**.

## 5. Restrictions

- **Blocked folders** (ctx.cc `GenerateBlockPaths`) **[source]**:
  - The home directory, Desktop, Documents and the default Downloads folder can't be picked themselves, but their subfolders can (`kDontBlockChildren`; "Don't allow users to share their entire home directory, entire desktop or entire documents folder … Similar restrictions for the downloads directory").
  - Blocked with every child: the Chrome install folder, `~/Library` (except `~/Library/CloudStorage`, `~/Library/Mobile Documents` and `~/Library/Containers`, which stay allowed), and many dot-folders and config files in home (`.ssh`, `.config`, `.cache`, shell rc files, `bin`, …). The list keeps growing; commits on 2026-12-09 and 2026-12-11 added `~/bin` and PowerShell folders.
  - The spec lets the browser either re-show the picker or reject with `AbortError` when the user picks a blocked folder (WICG §3.5). Chromium shows a "restricted directory" dialog that allows a retry (commit `29d4910985`) **[source]**.
  - So the user can't pick `Downloads` itself and must pick or create a subfolder such as `Downloads/Coretax` (the OS picker has a "New Folder" button). FSA-ART: "the browser may limit the user's ability to save to certain folders … core operating system folders like Windows, the macOS Library folders."
- **Subfolders**: `getDirectoryHandle(name, {create: true})` creates a subfolder, and `getFileHandle(name, {create: true})` creates a file (WHATWG §2.4; FSA-ART example). The Batch subfolder is one call.
- **Names** **[source]**:
  - The spec allows any non-empty name except `.`, `..` and names containing a path separator. Underlying file systems may add rules (WHATWG "valid file name").
  - Chromium also rejects any name that fails `base::i18n::IsFilenameLegal`, ignoring a leading dot. It rejects `.lnk`, `.scf`, `.url` and `{CLSID}` extensions, and file types Safe Browsing rates DANGEROUS. A rejected name gives "Name is not allowed." (mgr.cc `IsSafePathComponent`; dh.cc `GetChildURL`).
  - `.pdf` is unaffected. The cleaning rules already decided in [How Documents are named](../issues/06-how-documents-are-named.md) point 7 are stricter than this and still apply.
- **Collisions**: there is no automatic ` (1)`.
  - `getFileHandle(name, {create: true})` on an existing file returns that file (WHATWG §2.4.2), and `createWritable()` without `keepExistingData` starts from an empty buffer (WHATWG §2.3.2), so closing the stream **overwrites** the file.
  - To keep the "never overwritten, add ` (2)`" rule, the writer must probe first: `getFileHandle(name)` without `create` rejects with `NotFoundError` when the name is free (WHATWG §2.4.2), then try ` (2)`, ` (3)`, and so on.
  - A directory with the same name gives `TypeMismatchError`.
- **Size and rate**: nothing documented.
  - Each file costs a swap-file write, a hash, a Safe Browsing check and a quarantine mark on close (smh.cc) **[source]**.
  - A crash mid-write can leave a `*.crswap` file in the folder **[unverified]**: inferred from the swap-file design, not seen.
- **Platform bug**: on Windows, Chrome 157 rejected every `showDirectoryPicker()` with `AbortError` after a folder was chosen (BUG-win). The fix is labelled Merged-158 and Merged-159.

## 6. Permissions and Web Store

- The File System Access API needs no manifest permission. Neither the permission list (PERM) nor FSA-ART mentions one.
- `offscreen`, `sidePanel`, `storage` and `unlimitedStorage` carry no install warning (PERM).
- Dropping `chrome.downloads` removes the "Manage your downloads" warning (PERM).
- Store review treatment of FSA use and of an offscreen document justified as `BLOBS` is **[unverified]**.

## Recommended architecture

1. **Picking the folder: the popup** (the settings UI already decided in [ticket 07](../issues/07-what-the-injected-ui-looks-like.md)). It shows a "Pilih folder" button that calls `showDirectoryPicker({mode: 'readwrite', id: 'coretax'})`. It saves the handle in the extension's IndexedDB and shows the folder name (`handle.name`; the full path is not exposed).
   - Fallback if the popup proves unreliable: the same button in an extension tab (WXT unlisted page). The prototype decides.
   - Do not pick from the content script. The grant and the handle would belong to `coretaxdjp.pajak.go.id`, the prompt would name the tax site, and Coretax's own scripts could read the handle from their IndexedDB and with it read and write the folder.
2. **Holding the handle**: the extension origin's IndexedDB, as the only copy.
3. **Writing: an extension-origin document that lives for the whole Batch.**
   - First choice: the service worker itself, if Chromium allows FSA handles there. That needs one hop and no offscreen document.
   - Otherwise: an offscreen document (reason `BLOBS`), created at Batch start and closed at the end.
   - The writer, per Document:
     1. loads the handle;
     2. checks `queryPermission({mode: 'readwrite'})`;
     3. creates the Batch subfolder once;
     4. probes for a free name (` (2)`… suffixing);
     5. decodes base64 to bytes;
     6. calls `createWritable()`, then `write()`, then `close()`;
     7. reports success or failure per Document.
4. **Getting the bytes there**: main world catcher, then the content script (as now), then `runtime.sendMessage` to the service worker. The message carries the base64 `Content` string plus the target name, which stays well under the 64 MiB cap (MSG). The service worker either writes itself or forwards to the offscreen document.
5. **Permission check at Batch start**: before clicking the first row, the content script asks the writer for `queryPermission`.
   - If the answer is not `granted`, the Batch does not start. The card says the folder must be re-allowed and asks the user to click the extension icon. There, a "Izinkan akses folder" button calls `requestPermission({mode: 'readwrite'})` with the click as activation.
   - `action.openPopup()` (Chrome 127+, ACTION) may open the popup for them. Its gesture requirements are undocumented.
   - The same message covers "no folder picked yet".

**User-facing cost:**

- Once: pick a folder in the popup, which must be a subfolder of Downloads, Documents or Desktop, not the folder itself. In the popup there should be no second "edit files" prompt on Chrome 143+ **[source]**.
- After every browser restart, and possibly after the extension origin's pages all close **[unverified]**: one click on "Izinkan akses folder" in the popup before the next Batch. In the popup this should re-grant silently **[source]**. In an extension tab it shows Chrome's restore prompt, where "Allow on every visit" might remove the step for good **[unverified for extension origins]**.
- Never: Save As dialogs, "Ask where to save" warnings, or the multiple-downloads prompt.

**Consequences for earlier decisions:**

- [How Documents are named](../issues/06-how-documents-are-named.md) point 4 becomes "a folder the user picks (any allowed folder), with one subfolder per Batch inside it". The "parent folder inside Downloads" setting goes.
- Point 8 (the "Ask where to save" warning) and the one-time warning modal in ticket 07 go.
- Point 6 (collisions) is now implemented by the extension's own probe.
- Minimum Chrome to state: 143, for picking in the popup. On Windows, avoid 157 (BUG-win).

## Still needs the live prototype

1. `showDirectoryPicker` from the popup on the user's OS and Chrome version: does the popup survive the OS dialog, is the grant `granted` with no extra prompt, and does picking `Downloads` itself show the restricted-folder dialog?
2. After the popup closes, can the service worker (preferred) or an offscreen document load the handle from IndexedDB, see `granted`, and write ten PDFs into a new subfolder with no prompt, while "Ask where to save each file" is **on**?
3. Do the written files stay out of `chrome://downloads`, and is any `*.crswap` left behind?
4. After a full browser restart: what does `queryPermission` return, and does one click on "Izinkan akses folder" in the popup re-grant silently? In an extension tab, does the restore prompt offer "Allow on every visit" for the extension origin, and does it then survive restarts with no click?
5. How long does an extension-origin grant last with no extension tab open (popup closed, offscreen open or closed, an hour idle)?
6. Collision probe: run the same Batch twice into one subfolder and get ` (2)` names.
7. Time per Document for the FSA write (swap, hash, Safe Browsing and quarantine on close), for pace planning.
