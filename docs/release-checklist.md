# Release checklist

Run by the maintainer before publishing the GitHub Release draft (spec §13, §14). Copy the results into the release notes. Use your own account on the real Coretax, and only download Documents (do not change, cancel or create any document).

Version: `vX.Y.Z` · Date: · Browser and version:

## Before the first public release (v0.x included)

- [ ] Read the terms of use of Coretax and DJP on automation and third-party tools. If they forbid it, hold the release. Notes:

## Package

- [ ] The zip from the release draft, extracted, installs with Load unpacked in Chrome and in Brave with no errors on `chrome://extensions` / `brave://extensions`.
- [ ] The icon and the name "Unduh PDF Massal untuk Coretax" show; the popup shows the non-affiliation sentence at the bottom.

## On the real Coretax (own account, downloads only)

- [ ] eBupot: a "Halaman ini saja" Batch on one page. Files saved:
- [ ] e-Faktur Pajak Keluaran: a "Semua hasil filter" Batch over a filter whose results span at least 2 pages. Files saved:
- [ ] e-Faktur Pajak Keluaran: a "Halaman ini saja" Batch. Files saved:
- [ ] e-Faktur Pajak Masukan: one Batch. Files saved:
- [ ] Naming "per kolom" once: pick columns, check the preview, check the saved file names.
- [ ] "Hentikan" a Batch midway, open the same list again, then "Lanjutkan Batch sebelumnya": no file missing or saved twice.
- [ ] Session expiry during a Batch (let the session run out or log out in another tab): record what Coretax does (HTTP status, login page, response) and what the extension shows. Notes:
- [ ] Chrome: pick a folder, grant "Allow on every visit", restart the browser, run a Batch: folder access is still granted without asking again.
- [ ] Brave without the `file-system-access-api` flag: the Batch uses the Downloads route, asks for the `downloads` permission, shows the warning once, and files land in `Downloads/Coretax/<subfolder>`.
- [ ] For a "Semua hasil filter" Batch, the file count in the subfolder equals `TotalRecords` (minus the rows without a Document and the duplicates reported).

## Afterwards

- [ ] The results above are copied into the release notes.
- [ ] The release draft is published by hand.
