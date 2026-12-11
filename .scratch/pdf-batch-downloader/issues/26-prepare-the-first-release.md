# Prepare the first release

Status: ready-for-agent
Blocked by: 22, 23, 24, 25

## What to build

Per [spec](../spec.md) §12, §14: Indonesian `README.md` (install via Load unpacked, Developer mode stays on, manual updates, Brave note, disclaimer), `PRIVACY.md`, own icon, unminified store build script, the manual release checklist from §13 as a file, a GitHub Actions workflow that attaches the zip to a GitHub Release on a tag. Do not publish anything; publishing (and reading Coretax's terms first) is the maintainer's step.

## Acceptance criteria

- [ ] A tagged build produces a zip that loads unpacked in Chrome and Brave.
- [ ] README and PRIVACY state exactly what spec §12 says the extension reads and stores.
- [ ] The checklist file covers every item in spec §13.
