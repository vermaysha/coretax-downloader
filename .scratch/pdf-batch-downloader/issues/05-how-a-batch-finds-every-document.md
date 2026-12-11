# How a Batch finds every Document

Type: grilling
Status: resolved
Blocked by: 01, 03

## Question

For the 'every row matching the current filter' scope, how does a Batch enumerate Documents across pages: by driving the paginator, by raising the page size, or by reading the list request directly? Include how it knows it has seen them all and has no duplicates.

## Comments

- 2026-12-11, from the human, said while resolving [How a Document is fetched](03-how-a-document-is-fetched.md): the Batch must move to the next page by itself, as the reference extension did. Documents are fetched one at a time by clicking (decided there), so "reading the list request directly" can supply the total and the settle signal but not the Documents themselves.

## Answer

Resolved 2026-12-11 by grilling with the human. Facts from [Observe the live portal](01-observe-the-live-portal.md): lists are server-paged; the next button gets `p-disabled` on the last page; the paginator shows only the current page number and has no "first page" button; the total exists only as `TotalRecords` in the list response; turning a page fires one list request and replaces the `<tr>` nodes; e-Faktur reloads its list after every download.

1. **Start at page 1.** The "every row matching the current filter" scope always starts at page 1, whatever page is showing, by clicking the previous button until it is disabled.
2. **Walk with the paginator; leave page size alone.** On each page, fetch every Document top to bottom, then click next; stop once next is disabled and the last page is done. The rows-per-page setting stays as the user left it.
3. **Wait for real signals, not fixed delays.** A page is ready once its list response has arrived and its rows have rendered; the same applies after e-Faktur reloads its list following a download. Waiting has a time limit; past it, the Batch stops with a message. Its value is left to the pace decision.
4. **Read one number from list responses.** During a Batch the response reader may read `TotalRecords` from list responses, and nothing else from them. This widens point 7 of [How a Document is fetched](03-how-a-document-is-fetched.md), which limited the reader to file-download responses; the privacy statement must say so.
5. **Track position, not elements.** Progress is kept as (page, row index), since rows are re-rendered. Within a Batch, a Document whose `FileName` matches one already saved is not saved again and is reported as a duplicate.
6. **Check completeness at the end.** The rows processed are compared with `TotalRecords`; a difference is shown as a warning in the final report ("Coretax reported 312 rows, 310 processed"). It does not make the Batch a failure.
7. **Stop if the list changes under the Batch.** A list request the Batch did not cause (the user changes a filter, sorts, or turns a page) or a change of page address stops the Batch, with a report of what was saved. Whether the page is locked during a Batch belongs to [What the injected UI looks like](07-what-the-injected-ui-looks-like.md); resuming belongs to the "Interrupted Batches" fog.
8. **"Current page only" scope** processes the rows on the page showing, never touches the paginator, and its total is the number of rows on that page.
9. **End where it ends.** The table is left on the last page; no return to the starting page, no reload.

Open fact, assumed here: that e-Faktur stays on the same page when it reloads its list after a download on page 2 or later. Added to [Can the extension save a caught Document](08-can-the-extension-save-a-caught-document.md) to check; if it jumps back to page 1, points 2 and 5 are reopened.
