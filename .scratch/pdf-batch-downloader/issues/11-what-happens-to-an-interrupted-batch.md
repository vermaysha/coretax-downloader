# What happens to an interrupted Batch

Type: grilling
Status: resolved

## Question

A Batch can be cut short by a tab reload, navigation, closing the tab, a browser restart, the service worker being stopped, a stop by the user, or the list changing under it (which already stops it). Decide what survives each case: whether a Batch can be resumed or only restarted, whether a restart skips Documents already in the Batch subfolder (and how it knows, given names may come from columns), and what state is kept in `storage` for that.

## Answer

Resolved 2026-12-11 by grilling with the human (both rounds: "Ya semua OK").

1. **A cut ends the Batch where it is.** Reloading, navigating, closing the tab or the browser all end the Batch, because only the script in that page can click.
   - Nothing carries on in the background.
   - Every PDF already written stays.
   - A Document in flight is not written; files appear only once fully written, so there are no partial files.
   - While a Batch runs, the page sets a `beforeunload` guard, so the browser asks before the tab is closed or reloaded. The browser chooses that dialog's text.
2. **An interrupted Batch can be resumed.** This covers every cause of interruption: the tab cut, an expired session, "Hentikan", a page that never settles, or a pause after five failures that the user then stops. When the same Document List is opened again, the "Unduh semua PDF" button offers "Lanjutkan Batch sebelumnya (X dari Y)" next to "Mulai baru".
3. **Guard: the list must be identical.** Resume is offered only when all three match the record:
   - the page address;
   - the `Filters`, sort and `Rows` (page size) of the page's own list request, read from its body in the same main-world hook;
   - `TotalRecords`.

   Otherwise only "Mulai baru" is offered, with a short reason ("Filter atau jumlah data berbeda dari Batch sebelumnya"). So a new invoice arriving makes a Batch unresumable, on purpose.
4. **Getting back to the position.** Rewind to page 1, click next up to the recorded page (the same walk as [How a Batch finds every Document](05-how-a-batch-finds-every-document.md), no page-number jump), then continue at the row after the last one finished. The Document in flight at the cut is fetched again; if it had been written after all, the duplicate-`FileName` rule skips it.
5. **A resumed Batch is still one Batch.** It writes into the same subfolder, and it carries on the counts (saved, failed, no document, duplicate), the failure list, and the set of saved `FileName`s. The final report covers the whole Batch.
6. **The Batch record.**
   - **Where.** `storage.local`, so it survives a browser restart, with at most one record per Document List.
   - **What it holds.** Document List key, scope, guard values, last finished (page, row), subfolder, counts, failures, saved `FileName`s.
   - **When it is deleted.** When the Batch finishes, when the user picks "Mulai baru", or after 7 days.
   - **Finished Batches.** A finished Batch is not resumable. "Coba lagi yang gagal" lives only while its report card is open; after a reload, failures are re-fetched by a new Batch.
