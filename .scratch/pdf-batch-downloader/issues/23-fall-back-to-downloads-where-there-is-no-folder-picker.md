# Fall back to Downloads where there is no folder picker

Status: ready-for-agent
Blocked by: 20

## What to build

Per [spec](../spec.md) §7 fallback route: detect a missing `showDirectoryPicker`, request the optional `downloads` and `offscreen` permissions from the card, one-time "Ask where to save" warning modal, offscreen blob URL minting, `downloads.download` into `<parent>/<Batch subfolder>/` with `uniquify`, wait for completion, revoke.

## Acceptance criteria

- [ ] E2E with the picker removed in a test build: a current-page Batch lands in Playwright's download folder under `Coretax/<subfolder>/`.
- [ ] The warning modal shows once only.
- [ ] Chrome/Edge with the picker never request `downloads`.
