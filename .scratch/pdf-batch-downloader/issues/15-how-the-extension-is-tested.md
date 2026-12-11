# How the extension is tested

Type: grilling
Status: resolved

## Question

The portal needs a real login with OTP and cannot be reached from CI. Decide the testing approach: which logic is unit-tested against recorded fixtures (envelopes, list responses, DOM snapshots of eBupot and e-Faktur tables, all with fictional data), whether a local replica page like the UI prototype serves as an end-to-end harness, and what the manual checklist on the live portal is before each release. That checklist must include observing what Coretax does when the login session expires mid-Batch (see [How fast a Batch goes](10-how-fast-a-batch-goes.md)).

## Answer

Resolved 2026-12-11 by grilling with the human ("Ya semua OK"). Facts from the WXT docs (via Context7): Vitest is supported through the `WxtVitest` plugin, which polyfills `browser` in memory with `@webext-core/fake-browser` (storage included). WXT recommends Playwright for end-to-end tests, loading `.output/chrome-mv3`.

1. **Unit tests (Vitest + `WxtVitest`)** cover:
   - reading and checking the envelope, and stopping loudly when its shape changes;
   - the Document List and PDF button rule, on eBupot-like and e-Faktur-like table HTML;
   - naming: original, by columns, fallback, cleaning, the 150-character cap, ` (2)`;
   - the Document List key;
   - the resume guard;
   - pace rules (30 s, 60 s, pause after 5 in a row), with fake timers;
   - expired-session signals;
   - settings migration.

   All fixtures are hand-made with fictional data in the shapes recorded in [Observe the live portal](01-observe-the-live-portal.md). No real Coretax response is ever committed.
2. **Coretax replica for end-to-end tests (Playwright).** A local replica page in two variants, eBupot-like and e-Faktur-like. Its fake backend reproduces what was observed:
   - paging;
   - the list reload after each download (e-Faktur);
   - the false empty state on first load;
   - slow, error, empty-PDF and 401 responses;
   - the page's synthetic-click save.

   Playwright loads the built extension and routes every request for `https://coretaxdjp.pajak.go.id/**` to the replica, so content scripts match as on the real site while nothing reaches real Coretax. The same replica serves the demo video for store reviewers.
3. **Saving without the OS picker.**
   - A test-only build seeds the "picked folder" with an OPFS directory (`navigator.storage.getDirectory()`, same interface), and the tests inspect OPFS.
   - The `chrome.downloads` fallback is checked through Playwright's download folder.
   - The real picker and "Allow on every visit" are manual-only (point 4).
4. **Manual live checklist before each release**, run by the maintainer on their own account and recorded in the release notes. Downloads only; no tax data is changed.
   1. eBupot: a one-page Batch.
   2. e-Faktur Pajak Keluaran: an all-filtered Batch over at least 2 pages, and a current-page Batch.
   3. e-Faktur Pajak Masukan: one Batch.
   4. By-columns naming, once.
   5. Stop, then resume, once.
   6. Login session expiring mid-Batch: record what Coretax does, and confirm the Batch stops with the right reason. This is still unobserved; see [How fast a Batch goes](10-how-fast-a-batch-goes.md).
   7. Chrome: pick and grant a folder, restart the browser, confirm access is kept.
   8. Brave without the flag: the Downloads fallback and its optional-permission request.
   9. The file count matches `TotalRecords`.
5. **CI (GitHub Actions).** Every push and pull request runs the typecheck, unit tests, build, and end-to-end tests on the replica, in Playwright's bundled Chromium. A release comes only from a commit where all of it passes, plus the manual checklist.
6. **Field reports when Coretax changes.** When a Batch stops because the envelope or table shape is not recognised, the card offers "Salin info untuk laporan". It copies only non-sensitive facts for a GitHub issue: extension version, page path without query, envelope **field names** (not values), and table column count. This is how a Coretax change reaches the maintainer, since automated tests cannot see it.
