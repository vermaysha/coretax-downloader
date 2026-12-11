# How Documents are named

Type: grilling
Status: resolved
Blocked by: 01

## Question

What is each saved PDF called, and what is the Batch's subfolder called, given that Document Lists in different modules have different columns? Decide the default pattern, whether the user can change it, and what happens on name collisions or characters a filename cannot hold.

## Comments

- 2026-12-11, from the human, said while resolving [How a Document is fetched](03-how-a-document-is-fetched.md): the user must be able to choose where files are saved and how they are named. Known limits to weigh: the extension can only save unattended inside the Downloads folder (subfolders allowed); anywhere else needs a Save As dialog per file. The server supplies a `FileName` with every Document, so a name is always available without reading the row.

## Answer

Resolved 2026-12-11 by grilling with the human. Facts: every Document arrives with a server-chosen `FileName` (77 to 80 characters, content not read during observation); Chrome lets the extension save unattended only inside Downloads, creating subfolders as needed; Chrome replaces `%` with `_` and rejects path parts that start with a dot or end with a space or dot; its `uniquify` adds ` (1)` to ` (100)`; the "Ask where to save each file" setting prompts per file, extension downloads included, and cannot be read by an extension (see [How Chromium MV3 saves many files](02-how-chromium-mv3-saves-many-files.md)).

1. **Two naming modes, chosen per Document List.** "Original" (the default) uses the server's `FileName`, the same name a manual click gives. "By columns" builds the name from the Document List's columns. The choice and its settings are stored per Document List, recognised by its page address, since columns differ from list to list.
2. **"By columns" is picked, not typed.** The user picks columns from the list of that Document List's column headers, orders them, and picks a separator (default `_`). No free-text template in v1. A preview built from the first row is shown while choosing. Cell values are read from the row at the moment its PDF button is clicked.
3. **Fallback.** If a chosen column is missing or empty for a row, that Document is saved under its original name and the final report says so. The Batch does not stop.
4. **Location.** Every Batch is saved under one parent folder inside Downloads, default `Coretax`, whose path the user can change (for example `Pajak/Coretax/2026`). Saving outside Downloads is done only by changing Chrome's own download folder; the extension never uses Save As.
5. **One subfolder per Batch**, named by default `{page title} {date} {time}`, for example `Pajak Keluaran 2026-12-11 14.30`; the page title is the heading shown on the Coretax page. The format can be changed.
6. **Collisions.** Two different Documents that come out with the same name get ` (2)`, ` (3)`, and so on; a file is never overwritten. Separate from this, a repeated server `FileName` within one Batch is skipped as a duplicate (decided in [How a Batch finds every Document](05-how-a-batch-finds-every-document.md)).
7. **Cleaning.** `/ \ : * ? " < > |`, `%` and control characters become `_`; leading and trailing spaces and dots are dropped; the file name is capped at 150 characters, always keeping `.pdf`.
8. **"Ask where to save each file".** Before the first Batch the user is warned once to turn it off; the README says the same. How the warning looks belongs to [What the injected UI looks like](07-what-the-injected-ui-looks-like.md).

Consequence for privacy: in "by columns" mode the extension reads the cell text of the row it is about to download, to build a name. It stays in the browser. The privacy statement must cover it.

- 2026-12-11, reopened in part: point 4 (only inside Downloads, parent folder `Coretax`) and the warning in point 8 assume saving through `chrome.downloads`. The human chose saving into a folder picked once with the File System Access API instead ([Can a Batch write to a folder the user picks](09-can-a-batch-write-to-a-folder-the-user-picks.md)). If that research holds, the location becomes "a folder the user picks" and the Chrome-setting warning goes away; names, subfolder per Batch, collision and cleaning rules stand, though collisions will need the extension's own ` (2)` suffixing.
- 2026-12-11, settled by [Can the extension save a caught Document](08-can-the-extension-save-a-caught-document.md): point 4 now reads "every Batch is saved into a folder the user picks once (File System Access), as `<picked folder>/<Batch subfolder>/`; where the browser lacks the API (Brave by default), it falls back to `Downloads/<parent, default Coretax>/<Batch subfolder>/`". Point 8's warning applies only on that fallback. Collision suffixing ` (2)` is done by the extension on the folder route, by Chrome's `uniquify` on the fallback.
