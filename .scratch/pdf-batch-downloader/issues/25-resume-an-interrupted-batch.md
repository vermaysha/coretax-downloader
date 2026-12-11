# Resume an interrupted Batch

Status: ready-for-agent
Blocked by: 21, 22

## What to build

Per [spec](../spec.md) §10: `beforeunload` guard during a Batch, Batch record in `storage.local` updated after each Document, guard check (address, list request `Filters`/sort/`Rows`, `TotalRecords`), "Lanjutkan Batch sebelumnya (X dari Y)" / "Mulai baru" with reasons, resume walk to the recorded position, carried counts/failures/`FileName`s, record deletion on finish, "Mulai baru" or after 7 days.

## Acceptance criteria

- [ ] E2E: reload the replica mid-Batch, resume, end with every Document saved exactly once in one subfolder and one combined report.
- [ ] Changing the replica filter or total makes only "Mulai baru" available, with the reason.
- [ ] Unit: guard comparison and 7-day expiry.
