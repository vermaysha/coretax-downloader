# Show a Batch button on every Document List

Status: ready-for-agent
Blocked by: 18

## What to build

Implement recognition per [spec](../spec.md) §3 and the Batch button and popover from §11 (no Batch yet: "Mulai" may be inert). Continuous watching with a MutationObserver; one button per Document List in its toolbar; nothing on pages without one. Popup reports the Document Lists found on the active tab, or "tidak ditemukan" with the GitHub suggestion. Compute the Document List key per §9.

## Acceptance criteria

- [ ] Unit tests: the §3 rule accepts PDF buttons in eBupot-like and e-Faktur-like rows and rejects toolbar/header/paginator buttons and Edit/Cancel buttons; key derivation strips locale/query/hash and adds `#n`.
- [ ] E2E: the button appears after the replica's slow first load, and disappears when the table goes.
- [ ] A page with two tables gets two buttons.
