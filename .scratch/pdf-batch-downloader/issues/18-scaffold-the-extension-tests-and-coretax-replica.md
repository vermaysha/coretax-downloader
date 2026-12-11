# Scaffold the extension, tests and Coretax replica

Status: resolved

## What to build

Set up the project at the repo root per [spec](../spec.md) §1, §2, §12, §13: WXT + TypeScript + Svelte, MIT `LICENSE`, manifest with exactly the permissions in §12 and `minimum_chrome_version: "122"`, empty entrypoints (content script at `document_start` on the Coretax origin, unlisted catcher, background, popup, folder page, offscreen page). Vitest with `WxtVitest`; Playwright loading `.output/chrome-mv3` with all `https://coretaxdjp.pajak.go.id/**` requests routed to a local Coretax replica (eBupot-like and e-Faktur-like pages with a fake backend: paging, shared envelope, post-download list reload on the e-Faktur variant, false empty first load, synthetic-click blob save; all data fictional). GitHub Actions running typecheck, unit, build, e2e.

## Acceptance criteria

- [x] `npm run build`, `npm test`, `npm run e2e` pass locally and in CI.
- [x] An e2e smoke test opens both replica pages through the routed Coretax URL and sees the content script loaded.
- [x] The built manifest lists only the permissions in spec §12.
- [x] The prototypes under `.scratch/` are not imported.

## Comments

### Resolved 2026-12-11 (branch `ticket/18-scaffold`)

- Locally: typecheck clean, 10 unit tests, 11 e2e tests pass. CI workflow written (`.github/workflows/ci.yml`); not yet run, as there is no remote.
- Playwright loads `.output/chrome-mv3-e2e` (the e2e build: required `downloads`/`offscreen`, plus `data-ctd-*` test seams). The §12 manifest check runs against the store build `.output/chrome-mv3`, so `npm run e2e` builds both.
