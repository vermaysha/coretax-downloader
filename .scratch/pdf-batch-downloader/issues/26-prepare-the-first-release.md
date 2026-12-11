# Prepare the first release

Status: resolved
Blocked by: 22, 23, 24, 25

## What to build

Per [spec](../spec.md) §12, §14: Indonesian `README.md` (install via Load unpacked, Developer mode stays on, manual updates, Brave note, disclaimer), `PRIVACY.md`, own icon, unminified store build script, the manual release checklist from §13 as a file, a GitHub Actions workflow that attaches the zip to a GitHub Release on a tag. Do not publish anything; publishing (and reading Coretax's terms first) is the maintainer's step.

## Acceptance criteria

- [x] A tagged build produces a zip that loads unpacked in Chrome and Brave.
- [x] README and PRIVACY state exactly what spec §12 says the extension reads and stores.
- [x] The checklist file covers every item in spec §13.

## Notes

Resolved 2026-12-11. Loading the extracted zip in Chromium is an e2e test (`tests/e2e/release-zip.spec.ts`); Brave stays a line in `docs/release-checklist.md`. The tag workflow (`.github/workflows/release.yml`) makes a draft prerelease whose notes are the checklist; the maintainer publishes it.

Code differs from §12 in two places, and PRIVACY.md follows the code: the popup's naming preview reads the first row's cells outside a Batch (shown, never stored), and a Batch record older than 7 days is deleted when its list is next opened, not on a timer.
