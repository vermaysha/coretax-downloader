# Walk every page of the filtered list

Status: ready-for-agent
Blocked by: 20

## What to build

Scope "Semua hasil filter" per [spec](../spec.md) §5: rewind to page 1, walk with next, `TotalRecords` progress and end check, (page, row) tracking, duplicate `FileName` skip, stop when the list changes under the Batch (user filter/sort/page, address change), end on the last page. Batch button count during a Batch and disabling other Batch buttons (§11).

## Acceptance criteria

- [ ] E2E: starting from page 3 of a 3-page replica list saves every Document once, ends on the last page, and reports no mismatch.
- [ ] E2E: the e-Faktur variant's post-download reload does not lose position.
- [ ] E2E: changing the replica filter mid-Batch stops it with a report.
- [ ] A replica `TotalRecords` that disagrees with the rows produces the warning, not a failure.
