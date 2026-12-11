# Observe the live portal

Type: task
Status: resolved

## Question

Nothing is known yet about how today's Coretax shows a Document List or delivers a Document. With the human logged in and an account chosen (they must do both), observe at least two Document Lists in different modules (eBupot and one other, e.g. e-Faktur or SPT) through Claude in Chrome, read-only, and record:

- The DOM of a Document List: table markup, the row's PDF button, the paginator, the page-size control, the filter chips, and which UI library it appears to be.
- What happens on the network when a row's PDF button is clicked: endpoint, method, payload, where the auth token comes from, and how the PDF comes back (blob, base64, URL).
- What request loads the rows of a Document List, and whether it could list every row matching the filter.
- What differs between the two modules.

Human checklist: open Chrome, log in to Coretax, choose the taxpayer account, open an eBupot Document List with a few rows, then say go. Redact NPWP, names, and tokens in everything written down.

## Comments

### Interim notes, 2026-12-11 (ticket still claimed; second module not yet observed with rows)

**Portal shape**

- Each module is its own Angular 14.1.0 app on its own path, reached by a full page load: eBupot is `/withholding-slips-portal/` (root `whsportal-root`, API under `/withholdingslipsportal/api/`), e-Faktur is `/e-invoice-portal/` (root `einv-root`). UI library is PrimeNG in both.

**eBupot "my withholding slips" Document List** (`/withholding-slips-portal/id-ID/my-withholding-slips`, 4 rows, one page)

- Table: `nui-grid > div.ng-tablewrap > p-table > div.nui-tbl.p-datatable > div.p-datatable-wrapper > table.p-datatable-table`. Rows are `tr.p-selectable-row`. Two header rows (titles, then per-column filters). No checkbox column.
- The first cell ("AKSI") holds two buttons: `button.ng-actbtn[aria-label="View"] > i.pi.pi-eye` and `button.ng-actbtn.p-button-danger[aria-label="Download"] > i.pi.pi-file-pdf`.
- Toolbar (`div.ng-tools`, `div.ng-exportflat`): refresh (`aria-label="Muat ulang"`), a Tabel/Kartu view switch (`button.ng-viewseg__opt`), Filter, Atur Kolom, Export, and flat CSV / Excel / PDF export buttons (`button.ng-btn--csv`, `.ng-btn--excel`, ...). The grid has a card view over the same `<table>`.
- Paginator is stock PrimeNG: `p-paginator` with `button.p-paginator-prev`, `button.p-paginator-page`, `button.p-paginator-next` (`.p-disabled` + `disabled` at the end) and a rows-per-page `p-dropdown.p-paginator-rpp-options` (showing 10). No total-count text is rendered.
- List request: `POST /withholdingslipsportal/api/GetMyWithholdingSlip`, JSON body `{WithholdingType, TaxPeriod, TaxYear, First, Rows, SortField, SortOrder, Filters:[{PropertyName, Value, MatchMode, CaseSensitive, AsString}], LanguageId, TaxpayerAggregateIdentifier}`. Response `Payload: {TotalRecords, Data:[...]}`; each item carries about 50 fields including the identifiers the download request needs. So the list is server-paged by `First`/`Rows` and reports a total.
- Clicking a row's Download button (a synthetic `click()` works): `POST /withholdingslipsportal/api/DownloadWithholdingSlips/download-pdf-document`, JSON body `{WithholdingSlipsAggregateIdentifier, WithholdingSlipsRecordIdentifier, DocumentAggregateIdentifier, TaxpayerAggregateIdentifier, EbupotType, DocumentDate, TaxIdentificationNumber}`, all taken from the row's list item. This request shape is specific to eBupot.
- The PDF does not come back as a file. The response is JSON in a generic envelope: `{IsSuccessful, Message, ErrorType, Payload, Errors, IsDownloadFile: true, Content: <base64 PDF, ~164k chars for a 123 KB file>, FileName: <server-chosen, 77 chars, ends .pdf>, ContentType: "application/pdf", Type, ErrorCode, DocumentId, SystemException}`. The list response uses the same envelope with `IsDownloadFile: false`. The page then builds a `Blob` and calls `URL.createObjectURL` to save it.
- Both requests are XHR, not fetch.

**e-Faktur lists** (`/e-invoice-portal/id-ID/output-tax` and `/input-tax`)

- Different, older markup: a bare `p-table` with no `nui-grid` wrapper, a yellow header, a checkbox column plus an action column before the data columns, and page actions that change data (Buat Faktur, Upload Faktur, Hapus Dokumen). Paginator is the same PrimeNG one.
- Both lists were empty under their default filter, so the row PDF button and its request are not yet observed here.

**Not determined**

- Which request headers carry auth (bearer token vs cookies): the browser tool's privacy filter blocked reading header names.
- Whether the browser actually saved the two PDFs to disk after the synthetic clicks, and how the page triggers the save (no `a.click()` was seen).
- Pagination behaviour with more than one page.

## Answer

Observed 2026-12-11 through Claude in Chrome on the human's logged-in session, read-only: eBupot "my withholding slips" (4 rows, one page) and e-Faktur Pajak Keluaran (50 rows per page, several pages). Five PDFs were fetched by test clicks (2 eBupot, 3 e-Faktur). The interim notes above hold the eBupot detail; what follows adds e-Faktur and states what holds across both.

**What the two modules share**

- Angular 14.1.0 + PrimeNG, each module its own app on its own path with its own API prefix (`/withholding-slips-portal/` → `/withholdingslipsportal/api/`; `/e-invoice-portal/` → `/einvoiceportal/api/`). Moving between modules is a full page load.
- The Document List is a PrimeNG `p-table` rendering `table.p-datatable-table`, with a stock `p-paginator` (`.p-paginator-prev`, `.p-paginator-next` with `.p-disabled` at the ends, `.p-paginator-page.p-highlight`, rows-per-page `.p-paginator-rpp-options`).
- The row's PDF button is a `<button>` in the row containing an element with class `pi-file-pdf`. That icon class is the only marker common to both.
- Clicking it sends an XHR `POST` to a module-specific endpoint with a module-specific JSON body built from the row's data, and the response is JSON in one shared envelope: `{IsSuccessful, Message, ErrorType, Payload, Errors, IsDownloadFile, Content, FileName, ContentType, Type, ErrorCode, DocumentId, SystemException}`. For a Document: `IsDownloadFile: true`, `Content` = base64 PDF, `FileName` = a server-chosen name ending `.pdf`, `ContentType: "application/pdf"`. The page then makes a Blob and calls `URL.createObjectURL` to save it.
- List requests use the same envelope (`IsDownloadFile: false`) and are server-paged: body carries `First`, `Rows`, `SortField`, `SortOrder`, `Filters[]`, `LanguageId`, `TaxpayerAggregateIdentifier`; response `Payload: {TotalRecords, Data[]}`.
- A synthetic `button.click()` from page JavaScript triggers the download request in both modules.
- Server file names follow one visible pattern in both, roughly `<letter>_<2 digits>-<code>..._<words>_<lang code>_<long id>.pdf` (77 to 80 characters); the content was masked, so which row fields it encodes is not known.

**What differs**

| | eBupot | e-Faktur Pajak Keluaran |
|---|---|---|
| Wrapper | `nui-grid` (newer design, has a Tabel/Kartu view switch) | bare `p-table` in `div.scaled-datatable` (older design) |
| Columns before data | action column only | checkbox column (`p-tablecheckbox`), then action column |
| PDF button | `button.ng-actbtn.p-button-danger[aria-label="Download"] > i.pi.pi-file-pdf` | `button#DownloadButton.p-button-danger > span.p-button-icon.pi.pi-file-pdf` (the same `id` repeats on every row; no `aria-label`) |
| Other row buttons | View (`pi-eye`) | Edit (`#EditButton`, `pi-pencil`) and Cancel invoice (`#CancelButton`, `pi-stop-circle`), both of which change data |
| Download endpoint | `DownloadWithholdingSlips/download-pdf-document` | `DownloadInvoice/download-invoice-document` |
| Download body | `WithholdingSlipsAggregateIdentifier, WithholdingSlipsRecordIdentifier, DocumentAggregateIdentifier, TaxpayerAggregateIdentifier, EbupotType, DocumentDate, TaxIdentificationNumber` | `EInvoiceRecordIdentifier, EInvoiceAggregateIdentifier, DocumentAggregateIdentifier, TaxpayerAggregateIdentifier, LetterNumber, DocumentDate, EInvoiceMenuType, TaxInvoiceStatus` |
| List endpoint | `GetMyWithholdingSlip` | `outputinvoice/list` (body adds `SellerTaxpayerAggregateIdentifier`) |
| After a download | list not reloaded | the list request fires again and the rows re-render |
| Default page size | 10 | 50 |

**Pagination, seen on e-Faktur**

- Clicking `.p-paginator-next` fires one list request; a loading overlay (`.p-datatable-loading-overlay` / `.p-datatable-loading-icon`) shows while it runs; the `<tr>` nodes are replaced, not reused.
- The paginator shows only the current page number. Neither the page count nor the row total is rendered anywhere; the total exists only as `TotalRecords` in the list response.
- A click made while the list is still loading or re-rendering does nothing: the first synthetic click on e-Faktur, fired during the initial load, produced no download request; the same click after the list settled worked.

**Consequences for later tickets**

- Calling the download API directly needs per-module knowledge (endpoint, body fields, where each comes from). Clicking the button and reading the response envelope needs none.
- The envelope gives a module-independent way to recognise "this response is a Document" and hands over the bytes and a file name in one place.
- Any click-based approach must never touch the other buttons in the action cell, and must wait for the list to settle before each click, since e-Faktur re-renders after every download.

**Not determined**

- Which request headers carry auth (bearer token or cookies only). The browser tool's privacy filter blocked reading header names. Only matters if the extension calls the API itself.
- Whether the page's own save put the five test PDFs on disk, and by what mechanism it saves (no `a.click()` call was seen).
- The rows-per-page options offered, and the largest `Rows` the server accepts.
- Any module beyond these two (SPT, e-Faktur Pajak Masukan, Dokumen Lain): Pajak Masukan was seen only empty.
- Rate limits, and behaviour when the session expires.

### Addendum, 2026-12-11: e-Faktur Pajak Masukan, and what the human confirmed

- **Pajak Masukan** (`/e-invoice-portal/id-ID/input-tax`, 50 rows per page, several pages) behaves like Pajak Keluaran: same bare `p-table`, 21 cells per row, action cell holds `#EditButton` (`pi-pencil`) and `#DownloadButton` (`pi-file-pdf`), no cancel button. A synthetic click on the PDF button sent `POST /einvoiceportal/api/DownloadInvoice/download-invoice-document` with the same eight body fields as Pajak Keluaran and got the shared envelope back (`IsDownloadFile: true`, base64 PDF, server `FileName`) in about 0.4 s; the list (`inputinvoice/list`) then reloaded in about 0.2 s. One more PDF was fetched by this test.
- **Slow first load with a false empty state**: after opening the page, the table showed its "no data found" row for well over 10 seconds, with no loading overlay at the moment checked, before the 50 rows appeared. An empty table is therefore not proof that the list is empty.
- **The human confirmed the test PDFs were saved** to their Downloads folder, so the page's own save works when the PDF button is clicked synthetically, at least for single clicks spaced apart.
