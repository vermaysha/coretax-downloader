# Save the current page into a picked folder

Status: ready-for-agent
Blocked by: 19

## What to build

The first end-to-end Batch, scope "Halaman ini saja", folder route only: catcher (§4, envelope recognition, hold back the page save only during a Batch), one-at-a-time clicking with settle detection (§6 settle rule only), base64 to the service worker, folder page tab for pick/grant, permission check at Batch start with the "Akses folder diperlukan"/"Pilih folder dulu" card states, writing per §7 with original names, Batch subfolder, cleaning and ` (2)` per §8, the card's progress and end report per §11 (without retry), "no document" rows per §3.

## Acceptance criteria

- [ ] E2E (OPFS-seeded folder): a current-page Batch on both replica variants writes one PDF per Document, named by `FileName`, in one subfolder; no download appears in the browser's download list; the page's own save never fires during the Batch but does on a manual click after it.
- [ ] Unit: envelope parser accepts the shared shape, rejects others; cleaning and 150-char cap; free-name suffixing.
- [ ] Batch start without access shows the card state and opens the folder page.
