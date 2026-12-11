# Name files by columns and edit settings in the popup

Status: ready-for-agent
Blocked by: 20

## What to build

Per [spec](../spec.md) §8, §9, §11: popup settings for the active Document List (mode, column picker by header text, order, separator, first-row preview), subfolder format, fallback parent folder, folder state with "Ganti folder"/"Izinkan akses folder", reset with confirmation, footer disclaimer. Storage split (`sync`/`local`/IndexedDB), `v: 1` on every value, migration hook.

## Acceptance criteria

- [ ] Unit: name building from cells, fallback to `FileName` on a missing/empty column or unmatched header, separator, cleaning.
- [ ] E2E: choosing two columns in the popup changes the names written by the next Batch; reset restores defaults and keeps the folder.
- [ ] Settings survive a reload.
