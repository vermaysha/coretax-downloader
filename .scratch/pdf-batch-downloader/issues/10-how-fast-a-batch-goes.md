# How fast a Batch goes

Type: grilling
Status: resolved

## Question

Measured in [Can the extension save a caught Document](08-can-the-extension-save-a-caught-document.md): about 1 to 4 s per Document on e-Faktur (most of it the list reload after each download), about 1 s on eBupot, strictly sequential. Decide: any deliberate pause between Documents (to stay polite to Coretax), the time limit before a Document counts as failed and before a page that never settles stops the Batch, what happens when Coretax answers with errors in a row (back off, pause, stop), and what happens when the login session expires mid-Batch (how it is detected, and whether the Batch pauses for the user to log in again or stops). Also whether pace is a user setting at all.

## Answer

Resolved 2026-12-11 with the human ("Ya lanjutkan semua, semua sudah OK").

1. **No deliberate pause.** The next Document starts as soon as the previous response has arrived and the list has settled. One request in flight at a time is the throttle; to Coretax it looks like one person clicking quickly.
2. **Time limits.**
   - **Document.** No response within 30 s of the click: the Document is a failure ("waktu habis") and the Batch moves on.
   - **Page.** The list has not settled within 60 s after a page move or a reload: the Batch stops with "Halaman tidak selesai dimuat", because it no longer knows which rows are shown. The page limit is generous because e-Faktur's first load shows a false empty state for more than 10 s.
3. **Failures in a row.**
   - Five failed Documents in a row pause the Batch; they do not stop it. A failure is a server error, an empty PDF or a timeout.
   - The card shows "5 dokumen terakhir gagal: <last server message>" with **Lanjutkan** and **Hentikan**.
   - Any success resets the count.
   - Nothing is retried automatically during the Batch; the end-of-Batch failure list already offers a retry.
4. **Expired login session.**
   - **Detection.** Any of these three signals: a download or list response with HTTP 401 or 403; a response that is not the JSON envelope (for example a login page); or the tab leaving the Document List page.
   - **Effect.** The Batch stops with "Sesi Coretax berakhir. Silakan login lagi, lalu jalankan ulang.", and the report still counts what was saved.
   - **Why stop, not pause.** Logging in again reloads the page.
   - **Left to other tickets.** Whether a Batch can resume belongs to [What happens to an interrupted Batch](11-what-happens-to-an-interrupted-batch.md). Coretax's real behaviour on expiry has not been observed; checking it goes on the manual release checklist in [How the extension is tested](15-how-the-extension-is-tested.md).
5. **Pace is not a user setting.** The values (30 s, 60 s, 5 in a row) are constants in code, easy to change in a later release.
