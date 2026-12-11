# How Chromium MV3 saves many files

Research for [ticket 02](../issues/02-how-chromium-mv3-saves-many-files.md). Read on 2026-12-11.

Sources are primary only: developer.chrome.com, the W3C File API spec, wxt.dev, and Chromium source (`main` branch, read through the official GitHub mirror). Chromium source describes current behaviour, not a documented contract; it can change between releases. Each claim marked **[source]** rests on source code alone. Each claim marked **[unverified]** has no primary source behind it.

Source abbreviations:

- **DL**: https://developer.chrome.com/docs/extensions/reference/api/downloads
- **LIFE**: https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle
- **MIGRATE**: https://developer.chrome.com/docs/extensions/develop/migrate/to-service-workers
- **OFF**: https://developer.chrome.com/docs/extensions/reference/api/offscreen
- **CS**: https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts
- **NET**: https://developer.chrome.com/docs/extensions/develop/concepts/network-requests
- **MSG**: https://developer.chrome.com/docs/extensions/develop/concepts/messaging
- **PERM**: https://developer.chrome.com/docs/extensions/reference/permissions-list
- **api.cc**: https://github.com/chromium/chromium/blob/main/chrome/browser/extensions/api/downloads/downloads_api.cc
- **limiter.h / limiter.cc**: https://github.com/chromium/chromium/blob/main/chrome/browser/download/download_request_limiter.h and `.cc`
- **mgr.cc**: https://github.com/chromium/chromium/blob/main/content/browser/download/download_manager_impl.cc
- **dtd.cc**: https://github.com/chromium/chromium/blob/main/chrome/browser/download/download_target_determiner.cc
- **prt.h / prt.cc**: https://github.com/chromium/chromium/blob/main/components/download/public/common/download_path_reservation_tracker.h and https://github.com/chromium/chromium/blob/main/components/download/internal/common/download_path_reservation_tracker.cc

## Summary

`chrome.downloads.download({url, filename: 'Folder/name.pdf'})` called from the service worker is the only route that puts a file in a chosen Downloads subfolder without a prompt. Extension-initiated downloads skip the "download multiple files" limiter; page-initiated ones (including an `<a download>` click from a content script) do not. If the extension holds the bytes itself, it needs a URL to hand to `downloads.download`: a blob URL minted in an offscreen document is the documented route, because `URL.createObjectURL` does not exist in service workers. No rate or count limit on `downloads.download` is documented. The one user setting that breaks everything is "Ask where to save each file before downloading", which applies to extension downloads too.

## (a) Saving into a Downloads subfolder

- `filename` is "a file path relative to the Downloads directory to contain the downloaded file, possibly containing subdirectories. Absolute paths, empty paths, and paths containing back-references ".." will cause an error." (DL)
- The file can only land inside the user's Downloads directory. An extension cannot pick another location without `saveAs`. **[source]** dtd.cc `NotifyExtensionsDone`: "the target directory will be forced to download_prefs_->DownloadPath() since extensions cannot place downloaded files anywhere except there", and it sets `create_target_directory_ = true`, so the subfolder is created if missing.
- Filename validation, **[source]** api.cc `DownloadsDownloadFunction::RunInternal`:
  - every `%` is replaced with `_` before validation;
  - the path must pass `net::IsSafePortableRelativePath`, else the call fails with the invalid-filename error. Per https://github.com/chromium/chromium/blob/main/net/base/filename_util.h each path component must not be empty, be a Windows reserved name (CON, NUL...), contain illegal characters, begin with `.`, end with a space or `.`, or end with a Windows shell-integrated extension. These rules apply on every OS.
- The file extension may be corrected to match the response MIME type: `GenerateSafeFileName` runs on the suggested path with the download's MIME type. **[source]** dtd.cc.
- Over-long names are truncated to the filesystem limit. **[source]** prt.cc.
- The request "will include all cookies currently set for its hostname" for HTTP(S) URLs. `method` may be GET or POST, with `body` and extra `headers`. (DL) Unsafe header names are rejected. **[source]** api.cc.
- Login prompts for 401/407 are suppressed for API downloads. **[source]** api.cc (`set_do_not_prompt_for_login(true)`).
- **"Ask where to save each file before downloading"** (Chrome Settings > Downloads, https://support.google.com/chrome/answer/95759): when on, a Save As dialog appears per download. Extension API downloads are not exempt. **[source]** dtd.cc `NeedsConfirmation` returns `PREFERENCE` whenever the `PromptForDownload` pref is set; the only extension-related exemption there is for CRX installs. A Batch of hundreds would show hundreds of dialogs. No extension API to read this pref was found in the docs.

## (b) `conflictAction`, collisions, `onDeterminingFilename`

- `conflictAction` values (DL):
  - `uniquify`: "the filename is changed to include a counter before the filename extension" (default);
  - `overwrite`: "The existing file will be overwritten with the new file";
  - `prompt`: "The user will be prompted with a file chooser dialog."
- Uniquify writes `name (1).pdf` ... `name (100).pdf`, then makes one attempt with a timestamp suffix, then gives up. **[source]** prt.h `kMaxUniqueFiles = 100`, prt.cc `CreateUniqueFilename`. Uniquifying also accounts for in-flight reservations of other downloads, not only files on disk. **[source]** prt.h.
- `onDeterminingFilename` (DL):
  - fires during filename determination for downloads; an extension "may not register more than one listener";
  - "Each listener must call `suggest` exactly once"; return `true` to call it asynchronously; if it neither calls nor returns `true`, `suggest` is called automatically;
  - "The DownloadItem will not complete until all listeners have called `suggest`";
  - a suggestion carries `filename` (relative path, same restrictions) and `conflictAction`;
  - "If more than one extension overrides the filename, then the last extension installed whose listener passes a `suggestion` object to `suggest` wins."
- Consequence for our own `filename`: another installed extension with an `onDeterminingFilename` listener can override the name we pass to `download()`. DL says of the suggestion mechanism that `filename` "is ignored if there are any onDeterminingFilename listeners registered by any extensions". **[source]** api.cc `BeginFilenameDetermination`: the creator's filename is the starting value and "creator suggestions should be lower priority than any actual onDeterminingFilename listeners".
- A listener that never answers is cut off after 15 seconds and the current name is used. **[source]** api.cc `determine_filename_timeout_ = base::Seconds(15)`.

## (c) The "download multiple files" prompt

- The prompt comes from `DownloadRequestLimiter`, "designed to keep pages from downloading multiple files without user interaction." **[source]** limiter.h.
- State machine per tab, **[source]** limiter.h / limiter.cc:
  - the first download is allowed; the state becomes prompt-before-download;
  - a mouse click, Enter, space bar, or a browser-initiated navigation resets it to allow-one (scrolling does not);
  - a second download with no such interaction in between prompts the user; the answer "stays until the user navigates to a different host";
  - after the user allows, a re-prompt occurs every 50 downloads (`kMaxDownloadsAtOnce = 50`);
  - the per-site "Automatic downloads" content setting (Allow/Block) overrides the prompt. User-facing description: https://support.google.com/chrome/answer/95759.
- **Extension-initiated downloads skip the limiter.** **[source]** mgr.cc `BeginDownloadInternal` calls `CheckDownloadAllowed` (which leads to the limiter) only `if (rfh && content_initiated)`. api.cc builds `DownloadUrlParameters` without setting `content_initiated`, and the default is `false` (https://github.com/chromium/chromium/blob/main/components/download/public/common/download_url_parameters.cc). No developer.chrome.com page states this; it rests on source alone.
- **Page-initiated downloads are subject to it.** This covers the site's own download button when clicked by script, and an `<a download>` click issued from a content script. Script-issued clicks are not user input events, so the second file onward triggers the prompt unless the user has allowed automatic downloads for the site. The limiter mechanics are **[source]**; that a synthetic `click()` does not count as the user interaction the limiter listens for is **[unverified]** (inferred from `DidGetUserInteraction` receiving browser input events; not tested).

## (d) Saving bytes the extension already holds

`downloads.download` takes a `url`, not bytes (DL). DL does not list the allowed URL schemes. The extension must turn bytes into a URL.

- **Service worker**: `URL.createObjectURL` is not exposed. The File API spec declares it `[Exposed=(Window,DedicatedWorker,SharedWorker)]`, which omits service workers (https://w3c.github.io/FileAPI/#url). MIGRATE says service workers "can't access the DOM or the `window` interface" and that such work moves to an offscreen document. The alternative without a DOM is a base64 `data:` URL passed to `downloads.download`; DL neither confirms that scheme is accepted nor gives a size limit, so this is **[unverified]**. Chromium caps URLs passed between processes at 2 MiB (`kMaxURLChars`, https://github.com/chromium/chromium/blob/main/url/url_constants.h); whether that cap applies to a data URL given to `downloads.download` is **[unverified]**. Base64 inflates size by a third.
- **Offscreen document**: the documented route for blobs. Reason `BLOBS`: "the offscreen document needs to interact with Blob objects (including `URL.createObjectURL()`)" (OFF). Constraints (OFF):
  - needs the `"offscreen"` permission (no install warning, PERM); Chrome 109+;
  - only one offscreen document open per extension at a time;
  - "The `runtime` API is the only extensions API supported by offscreen documents", so `chrome.downloads` is not callable there. The document mints the blob URL and messages it to the service worker, which calls `downloads.download`;
  - its URL "must be a static HTML file bundled with the extension";
  - only `AUDIO_PLAYBACK` has a lifetime limit; "All other reasons don't set lifetime limits."
  - Blob URLs live until revoked or until "the global that created the URL itself goes away" (https://w3c.github.io/FileAPI/#url-model), so the offscreen document must stay open until the download completes, and should revoke each URL afterwards to free memory.
  - That a `blob:chrome-extension://...` URL from an offscreen document is accepted by `downloads.download` in the service worker is not stated in OFF or DL. mgr.cc resolves a loader factory for any blob URL passed to `DownloadUrl`, which is consistent with it, but the end-to-end path is **[unverified]** here and should be confirmed in a prototype.
- **Content script**: cannot call `chrome.downloads`. Content scripts can use only `dom`, `i18n`, `storage` and part of `runtime`; "Content scripts are unable to access other APIs directly" (CS). Options:
  - click an `<a download href=blob:...>` it creates. That is a page-initiated download: subject to (c), and it cannot choose a subfolder by itself. The service worker could redirect it with `onDeterminingFilename` (see f);
  - send the bytes to the service worker. Chrome messaging "use[s] JSON serialization", not structured clone, and "the maximum size of a message is 64 MiB" (MSG). Blobs and ArrayBuffers therefore do not pass as-is; bytes must be encoded (e.g. base64), which costs memory and time per file;
  - whether a blob URL minted in a content script (page origin) can be downloaded by `downloads.download` from the service worker is **[unverified]**; no primary source found.
- **Who can fetch**: "Content scripts initiate requests on behalf of the web origin that the content script has been injected into"; "Cross-origin requests are always treated as such in content scripts, even if the extension has host permissions." The service worker and extension pages can fetch cross-origin when the host is in `host_permissions` (NET). NET does not cover cookies or credentials.
- **No bytes needed at all**: if the PDF has a plain URL (GET or POST with a body), `downloads.download` can fetch it directly with the site's cookies, plus custom `headers` (DL). Whether Coretax's endpoint fits this is a question for another ticket.

## (e) Service-worker termination during a long run

- Chrome terminates the worker (LIFE):
  - "After 30 seconds of inactivity";
  - "When a single request, such as an event or API call, takes longer than 5 minutes to process";
  - "When a `fetch()` response takes more than 30 seconds to arrive."
- "Events and calls to extension APIs reset these timers" (Chrome 110+). The former hard five-minute cap was removed in Chrome 110 (https://developer.chrome.com/blog/longer-esw-lifetimes).
- Other documented resets (LIFE): messages from an offscreen document (109); sending a message on a long-lived port (114; merely opening a port no longer counts); active WebSockets (116); native messaging (105).
- A Batch that keeps calling `downloads.download` and receiving `downloads.onChanged` events or content-script messages keeps resetting the idle timer by its own activity. LIFE does not mention downloads; whether an in-progress download with no events keeps the worker alive is not documented.
- Deliberate keepalive: "you can periodically call a trivial extension API to reset the timeout counter", reserved for "exceptional cases"; a permanent keepalive is allowed only for enterprise/education managed devices (MIGRATE).
- Surviving termination, the documented guidance:
  - "Any global variables you set will be lost if the service worker shuts down"; "save values to storage" and "use storage APIs as the source of truth" (LIFE, MIGRATE). `storage.session` and `storage.local` are the listed options;
  - register listeners at the top level, "synchronously on initial script execution", so events restart the worker and reach the handler (https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/events);
  - timers "are canceled whenever the service worker is terminated"; use `chrome.alarms` (minimum period 30 s since Chrome 120) (MIGRATE, LIFE);
  - "extensions should prepare for unexpected termination by persisting state" (blog above).
- Downloads themselves run in the browser process, so a started download continues after the worker dies; the worker can rebuild its view with `downloads.search` (DL). That downloads outlive the worker is an inference from the architecture, **[unverified]** by any doc statement.
- If the queue lives in the content script (page context) and the worker only executes single `download` requests, worker termination loses nothing but in-flight message replies. This is a design observation, not a sourced fact.

## (f) Observing and renaming downloads the page starts

- `downloads.onCreated` "fires with the DownloadItem object when a download begins"; `onChanged` fires when any property except `bytesReceived` and `estimatedEndTime` changes, giving `state` (`in_progress`, `interrupted`, `complete`), `filename`, `error` (DL). Both fire for every download in the profile, not only the extension's.
- Telling them apart: `DownloadItem.byExtensionId` is set only "if this download was initiated by an extension". Matching a page download to a Document must rely on `url`, `finalUrl`, `referrer`, `mime`, the suggested `filename`, and timing (DL). Blob-URL downloads carry no meaningful server URL, so matching them is by order and timing only (inference).
- Renaming: `onDeterminingFilename` is the only hook. It can return a relative path with subfolders, so a page-initiated download can be moved into `Downloads/<Batch folder>/name.pdf` (DL). **[source]** dtd.cc notifies extensions for every download without a forced path, page-initiated included.
- Caveats: one listener per extension; another extension installed later wins conflicts; the listener sees every download in the browser while registered, so it must pass through anything that is not ours by calling `suggest()` with no argument (DL); 15 s timeout **[source]**.
- No API renames or moves a file after it completes. DL lists `open`, `show`, `removeFile`, `erase`, none of which rename.
- Failures surface as `state: interrupted` with an `error` from the `InterruptReason` list (`NETWORK_FAILED`, `SERVER_UNAUTHORIZED`, `SERVER_FORBIDDEN`, `USER_CANCELED`, ...) (DL). A server returning an HTML error page with status 200 still "completes"; `mime` and `fileSize` are the only signals (inference from the field list).

## (g) Rate or count limits

- DL documents no quota, rate limit, or concurrency cap for `downloads.download`. Nothing was found in api.cc either.
- Numbers that do exist:
  - `downloads.search` returns at most 1000 items by default; `limit: 0` returns all (DL);
  - file-existence checks happen at most once every 10 seconds (DL);
  - uniquify counter stops at 100 **[source]**;
  - page-initiated: re-prompt every 50 downloads **[source]**;
  - messaging: 64 MiB per message (MSG);
  - one offscreen document per extension (OFF);
  - `onDeterminingFilename` timeout 15 s **[source]**.
- How many downloads Chromium runs in parallel, and any per-host connection limit, were not researched to a primary source: **[unverified]**.
- Download UI: hundreds of downloads each surface in the download bubble. `downloads.setUiOptions({enabled: false})` hides it for the whole profile and needs the extra `"downloads.ui"` permission (DL).

## (h) What WXT adds or constrains

- `browser` is imported from `wxt/browser`; "WXT's `browser` types are based on the `@types/chrome` package", with types under the `Browser` namespace (e.g. `Browser.downloads.DownloadItem`). Promise style works in MV3. "If an API is not available, it will be `undefined`" and "Types will not help you here." (https://wxt.dev/guide/essentials/extension-apis)
- Permissions are not inferred: "Most of the time, you need to manually add permissions to your manifest." Set `manifest.permissions` and `manifest.host_permissions` in `wxt.config.ts`. Only `tabs` and `scripting` (dev mode, for hot reload) and `sidepanel` are added automatically. (https://wxt.dev/guide/essentials/config/manifest)
- Install warnings: `downloads`, `downloads.open` and `downloads.ui` each show "Manage your downloads"; `offscreen`, `storage`, `alarms`, `scripting` show none (PERM).
- No dedicated offscreen entrypoint type. An offscreen document is an **unlisted page**: `entrypoints/offscreen.html` or `entrypoints/offscreen/index.html`, output at `/offscreen.html`, "not referenced in the `manifest.json`", then opened with `browser.offscreen.createDocument({ url: '/offscreen.html', reasons: ['BLOBS'], justification })`. (https://wxt.dev/guide/essentials/entrypoints; the page never mentions "offscreen")
- Background: `defineBackground`'s `main` "CANNOT BE ASYNC", and no runtime code may sit outside `main`, because WXT imports entrypoints in Node at build time. Register `browser.downloads.*` listeners synchronously inside `main`. (https://wxt.dev/guide/essentials/entrypoints, https://wxt.dev/guide/essentials/extension-apis)
- Content scripts: `defineContentScript` accepts `world: 'ISOLATED' | 'MAIN'` and `registration: 'manifest' | 'runtime'`. (https://wxt.dev/guide/essentials/entrypoints)

## What this means for the two candidate approaches

| | Extension fetches or points at the PDF, saves via `downloads.download` | Extension triggers the site's own download button |
|---|---|---|
| Subfolder | `filename: 'Folder/x.pdf'`, direct | only through `onDeterminingFilename` |
| File naming | chosen up front | chosen in the listener, after matching the download to a Document |
| Multi-download prompt | skipped **[source]** | applies; user must allow once, re-asked every 50 **[source]** |
| Extra pieces | offscreen document if bytes are held (blob URL); none if a plain URL works | `onDeterminingFilename` listener that sees all browser downloads |
| Knowing a Document succeeded | download id returned by our own call | must correlate `onCreated` items to clicks |
| Shared risks | "Ask where to save each file" setting; other extensions overriding names | same |

## Not verified

- Blob URL from an offscreen document accepted by `downloads.download` in the service worker: consistent with source, not stated in docs. Prototype it.
- Blob URL minted in a content script used by the service worker: no source.
- `data:` URLs passed to `downloads.download`: neither acceptance nor size limit has a source.
- Synthetic `click()` not counting as user interaction for the limiter: inferred.
- Downloads continuing after the worker terminates; parallel download caps: no doc statement.
- Nothing here was run in a browser.
