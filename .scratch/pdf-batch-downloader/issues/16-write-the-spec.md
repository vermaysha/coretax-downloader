# Write the spec

Type: task
Status: resolved
Blocked by: 10, 11, 12, 13, 14, 15, 17

## Question

Assemble every decision on the map into `.scratch/pdf-batch-downloader/spec.md`, an implementation-ready spec for the extension, citing the tickets and ADRs it rests on, and split it into build tickets per `docs/agents/issue-tracker.md`.

## Answer

Done 2026-12-11: [spec.md](../spec.md) gathers every decision on the map, citing its tickets and both ADRs, and splits the build into nine tickets, `issues/18` to `issues/26`, each `Status: ready-for-agent` with `Blocked by:` lines. They are build tickets, not map tickets, so they carry no `Type:` line. One fact was added while writing: `minimum_chrome_version` 122, the version that brought the persistent "Allow on every visit" folder permission.
