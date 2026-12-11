# Handle time limits, failures and expired sessions

Status: ready-for-agent
Blocked by: 21

## What to build

Per [spec](../spec.md) §6 and §4 point 4: 30 s Document limit, 60 s page limit, pause after 5 failures in a row with Lanjutkan/Hentikan, expired-session signals and stop message, loud stop with "Salin info untuk laporan" on an unrecognised shape, failure list and "Coba lagi yang gagal" in the end report (§11).

## Acceptance criteria

- [ ] Unit with fake timers: each limit and the 5-in-a-row counter (reset on success).
- [ ] E2E on the replica: an error response and an empty PDF land in the failure list and the Batch continues; five in a row pause it; a 401 stops it with the session message; a non-envelope response stops it and the copied info holds field names but no values.
- [ ] Retry re-fetches only the failed Documents into the same subfolder.
