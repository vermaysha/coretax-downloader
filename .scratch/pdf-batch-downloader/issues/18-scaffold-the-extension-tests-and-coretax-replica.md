# Scaffold the extension, tests and Coretax replica

Status: ready-for-agent

## What to build

Set up the project at the repo root per [spec](../spec.md) §1, §2, §12, §13: WXT + TypeScript + Svelte, MIT `LICENSE`, manifest with exactly the permissions in §12 and `minimum_chrome_version: "122"`, empty entrypoints (content script at `document_start` on the Coretax origin, unlisted catcher, background, popup, folder page, offscreen page). Vitest with `WxtVitest`; Playwright loading `.output/chrome-mv3` with all `https://coretaxdjp.pajak.go.id/**` requests routed to a local Coretax replica (eBupot-like and e-Faktur-like pages with a fake backend: paging, shared envelope, post-download list reload on the e-Faktur variant, false empty first load, synthetic-click blob save; all data fictional). GitHub Actions running typecheck, unit, build, e2e.

## Acceptance criteria

- [ ] `npm run build`, `npm test`, `npm run e2e` pass locally and in CI.
- [ ] An e2e smoke test opens both replica pages through the routed Coretax URL and sees the content script loaded.
- [ ] The built manifest lists only the permissions in spec §12.
- [ ] The prototypes under `.scratch/` are not imported.
