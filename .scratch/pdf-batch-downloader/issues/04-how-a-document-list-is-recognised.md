# How a Document List is recognised

Type: grilling
Status: resolved
Blocked by: 01

## Question

With no per-module code, what makes the extension treat a table as a Document List, and a button as that row's PDF button? Decide the detection rule and what happens on pages with several tables, or with none.

## Answer

Resolved 2026-12-11 by grilling with the human. Facts from [Observe the live portal](01-observe-the-live-portal.md): the only marker shared by eBupot and e-Faktur is an element with class `pi-file-pdf` inside the PDF button; both toolbars also carry red PDF export buttons, outside the table rows; e-Faktur rows put Edit and Cancel invoice buttons beside the PDF button.

1. **The rule.** A PDF button is a `<button>` inside a table body row (`tbody tr`) that contains an element with class `pi-file-pdf`. A Document List is a table with at least one such button. Buttons in the header, toolbar, paginator, or outside the table never count, whatever their icon. The rule does not require PrimeNG classes on the table, so a change of wrapper does not break it.
2. **The only gate for clicking a row.** Inside a Document List the extension clicks nothing but buttons that pass rule 1, and re-checks that the button still passes immediately before each click, because e-Faktur re-renders its rows after every download. This is what keeps Edit and Cancel invoice untouched. The only other click a Batch may make is moving to the next page, whose rule belongs to [How a Batch finds every Document](05-how-a-batch-finds-every-document.md).
3. **Rows with no PDF button**, or only a disabled one (`disabled`), are skipped and reported at the end of the Batch as "no document". They are not failures and are not offered for retry.
4. **Several PDF buttons in one row**: each is its own Document and all are downloaded. Not yet seen on the portal. `GLOSSARY.md` now defines Document as one PDF offered by one PDF button in a row.
5. **Several Document Lists on one page**: each gets its own Batch button; only one Batch runs per tab at a time.
6. **A page with no Document List** shows nothing from the extension: no message, no disabled button.
7. **Keep watching, not one check.** Recognition runs continuously because Coretax is a slow single-page app (Pajak Masukan showed its empty state for more than 10 s before rows appeared, and moving between menus does not always reload the page). The Batch button appears once the first PDF button exists and disappears when the Document List goes. A list with no matching rows gets no Batch button.

Known weakness, accepted: if Coretax changes the icon class, the extension finds no Document List anywhere and shows nothing. How a user learns of that is left to [What the injected UI looks like](07-what-the-injected-ui-looks-like.md).
