# How settings are stored

Type: grilling
Status: resolved

## Question

Settings are edited in the popup and an extension tab (naming mode and columns per Document List keyed by page address, Batch subfolder format, the picked folder handle in IndexedDB, fallback parent folder). Decide: `storage.local` or `storage.sync` (sync would carry the naming choices to the user's other browsers but not the folder handle), what the key for a Document List is exactly (path only, or path plus something), defaults, and whether there is a reset.

Note from [What happens to an interrupted Batch](11-what-happens-to-an-interrupted-batch.md): a Batch record (resume state) also lives in `storage.local`, one per Document List, keyed the same way as the per-list settings; decide the shared key with that in mind.

## Answer

Resolved 2026-12-11 by grilling with the human ("Ya semua OK"). Facts from the Chrome `storage` reference (via Context7):
- `storage.sync` holds about 100 KB in all, 8 KB per item, 512 items and 120 writes a minute; it syncs across the user's signed-in browsers and behaves like `local` when sync is off.
- `storage.local` holds 10 MB.
- Both are readable by content scripts by default.

1. **Three stores.**
   - `storage.sync` holds settings: per Document List the naming mode, columns and separator; the Batch subfolder format; the fallback parent folder. These are small, a few hundred bytes per list.
   - `storage.local` holds Batch records for resuming ([What happens to an interrupted Batch](11-what-happens-to-an-interrupted-batch.md)), because they can be large and only mean something in this browser.
   - The extension's IndexedDB holds the picked folder handle. It cannot sync, so each browser picks its folder once.
2. **The Document List key.**
   - **Form.** The page path without the locale segment, query and hash, plus the list's order among Document Lists on that page. For example `/e-invoice-portal/id-ID/output-tax` becomes `e-invoice-portal/output-tax#1`.
   - **Why.** Settings survive switching Coretax to `en-US`. The suffix handles pages holding more than one Document List.
   - **Shared.** Settings and Batch records use the same key.
3. **Columns are stored by header text**, not position, so a reordered table still names correctly. If the headers change (for example a language switch), the Document falls back to its original name and the report says so, as in [How Documents are named](06-how-documents-are-named.md) point 3.
4. **Defaults.**
   - Naming mode "original", separator `_`.
   - Subfolder format `{page title} {date} {time}`.
   - Fallback parent folder `Coretax`.
   - No folder picked. On browsers with the picker, the first Batch's card asks the user to pick one in the extension tab before it starts.
5. **Reset.**
   - The popup has "Kembalikan semua setelan ke bawaan", with a confirmation. It clears all settings and Batch records but keeps the picked folder, which has its own "Ganti folder".
   - To reset one list, choose "original" again.
6. **Versioned format.** Every stored value carries a format version (`v: 1`), so a later release can migrate old data instead of misreading it.
