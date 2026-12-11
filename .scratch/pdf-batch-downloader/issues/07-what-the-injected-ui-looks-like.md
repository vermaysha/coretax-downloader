# What the injected UI looks like

Type: prototype
Status: resolved
Blocked by: 01, 04

## Question

What do the Batch button, the scope choice, the progress panel, and the end-of-Batch failure list look like and say, sitting inside Coretax's real toolbar? Prototype it against the DOM recorded in Observe the live portal.

## Comments

- 2026-12-11, from [How a Document List is recognised](04-how-a-document-list-is-recognised.md): each Document List on a page gets its own Batch button; only one Batch per tab at a time, so the other buttons must show they are unavailable while one runs; pages with no Document List show nothing. Open for this ticket: whether the popup says "no Document List found on this page", so a user can tell "nothing here" from "Coretax changed and the extension no longer recognises it".
- 2026-12-11, from [How Documents are named](06-how-documents-are-named.md): the UI must offer, per Document List, the naming mode (original or by columns), a column picker with order, separator and a first-row preview, the parent folder, and the Batch subfolder format; plus a one-time warning before the first Batch to turn off Chrome's "Ask where to save each file". Where these live (popup settings, or beside the Batch button) is for this ticket.
- 2026-12-11, prototype built: [PROTOTYPE-injected-ui.html](../prototypes/PROTOTYPE-injected-ui.html), opened by double-clicking. Three variants on a replica of the Pajak Keluaran page with fictional data, switchable with `?variant=A|B|C` or the bottom bar, which also simulates states (start, running, done with failures, list changed mid-Batch, page with no Document List), the extension popup, and the one-time warning. A: a "Unduh semua PDF" button in the table toolbar with a small popover, a floating progress/report card, naming and folder settings in the popup. B: a strip above the table holding scope, naming and folder inline, the table locked during a Batch, per-row status badges. C: a tab on the right edge opening a drawer with numbered steps (scope, naming, location), then progress and a per-Document log. Awaiting the human's pick.

## Answer

Resolved 2026-12-11 with the human, who picked variant A of [PROTOTYPE-injected-ui.html](../prototypes/PROTOTYPE-injected-ui.html). The prototype stays in `prototypes/` as the primary source (no git repo yet, so no throwaway branch); it is not production code.

1. **Entry point.** Each Document List gets an "⬇ Unduh semua PDF" button placed in its own toolbar, next to Coretax's export icons. While a Batch runs in the tab, that button shows the count (for example "⏳ 12/37") and every other Batch button on the page is disabled.
2. **Before starting.** Clicking the button opens a small popover: scope ("Semua hasil filter" / "Halaman ini saja"), a one-line summary of the naming mode and target folder, a link to the extension's settings, then "Mulai" and "Batal".
3. **Settings live in the popup**, not on the page: per Document List, the naming mode (original or by columns, with column picker, order, separator and first-row preview), plus the parent folder and the Batch subfolder format (decided in [How Documents are named](06-how-documents-are-named.md)).
4. **During a Batch**, a floating card in the bottom-right corner shows "X dari Y baris", the page, a progress bar, the file being saved, running counts (saved, failed, no document, duplicate), the reminder "Jangan ubah filter atau halaman selama Batch berjalan", and "Hentikan".
5. **No table lock.** The page stays usable; changing the filter or page stops the Batch, as decided in [How a Batch finds every Document](05-how-a-batch-finds-every-document.md).
6. **End of a Batch**, in the same card: finished or stopped (with the reason), how many PDFs were saved and where, rows processed, no-document and duplicate counts, the `TotalRecords` mismatch warning when there is one, the failure list (row, document number, reason), and "Coba lagi yang gagal", "Buka folder", "Tutup".
7. **One-time warning** before the first Batch: a modal asking the user to turn off Chrome's "Tanyakan lokasi penyimpanan setiap file sebelum mendownload", explaining why and that the extension cannot check it; "Sudah dimatikan, mulai" or "Batal".
8. **The popup reports detection.** On a page with no Document List it says so and suggests reporting on GitHub if the page clearly has PDF buttons, which is how a user learns that Coretax may have changed. Otherwise it shows how many Document Lists were found and whether a Batch is running.
9. **Copy** in the prototype is the starting text for the spec; it may be polished during implementation.
- 2026-12-11, amended by [Can the extension save a caught Document](08-can-the-extension-save-a-caught-document.md): point 3, the folder is picked and granted in an extension page opened as a tab from the popup (a popup grant lapses when the popup closes; the tab offers "Allow on every visit"); the popup shows the chosen folder and its access state. Point 7, the "Ask where to save" warning appears only on the `chrome.downloads` fallback. New card state at Batch start: "Akses folder diperlukan" with a button that opens that tab.
