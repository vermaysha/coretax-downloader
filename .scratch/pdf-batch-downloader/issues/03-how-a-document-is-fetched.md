# How a Document is fetched

Type: grilling
Status: resolved
Blocked by: 01, 02

## Question

Does the extension get each Document by clicking the row's PDF button and catching the resulting download, or by calling Coretax's endpoint itself? Decide from what Observe the live portal and How Chromium MV3 saves many files found, weighing fragility under UI changes against fragility under API changes.

## Comments

- 2026-12-11, from the human, said outside this ticket's session: they prefer clicking the row's PDF button directly, as the reference extension drove the page by clicks, over calling the API with auth headers. Not yet a resolution: still open is whether the page's own save is kept (subject to Chrome's multi-download prompt and no control over name or folder) or the response envelope is read and the extension saves the bytes itself.

## Answer

Resolved 2026-12-11 by grilling with the human.

1. **Click, never call.** The extension gets each Document by clicking the PDF button in its row, so Coretax's own page sends the request with its own authentication. The extension never calls a Coretax download endpoint itself and never touches tokens. Reason: endpoints and request bodies differ per module, the button does not (see [Observe the live portal](01-observe-the-live-portal.md)).
2. **The extension saves, not the page.** A script in the page's main world reads the response to that click; when the shared envelope says `IsDownloadFile: true`, the extension takes `Content` (base64 PDF) and `FileName` and saves the file itself through `chrome.downloads`. Reason: no "download multiple files" prompt, a subfolder per Batch, control of the name, and a definite success or failure per Document (see [How Chromium MV3 saves many files](02-how-chromium-mv3-saves-many-files.md)).
3. **One at a time.** Within a Batch, Documents are fetched in sequence: click, wait for the response, then the next row. No parallel clicks. That is how a response is matched to its row, and e-Faktur re-renders its list after every download.
4. **No double save.** While a Batch runs, the page's own save is held back, so each Document is saved once, by the extension. Outside a Batch the PDF button behaves as Coretax made it, untouched.
5. **What counts as a failed Document.** Either the response arrives with `IsSuccessful: false` or without PDF content (the server's message is recorded), or no response arrives within a time limit after the click. Both go on the end-of-Batch failure list and the Batch moves on. The time limit's value is left to the pace decision.
6. **If the envelope changes, stop loudly.** If a response can no longer be recognised as a Document, the Batch stops with a clear message that Coretax changed and the extension needs an update. It does not silently fall back to the page's own save.
7. **Reach of the response reader.** It is installed on every Coretax page, attends only to responses that declare themselves a file download, and passes them to the extension only while a Batch is running. Other responses are not read for content by it, not stored, and nothing leaves the browser.
8. **Prove the chain before the spec.** Catching the response in the main world, handing the bytes to the extension, saving into a subfolder via an offscreen document, and holding back the page's save has not been shown working end to end. A prototype ticket, [Can the extension save a caught Document](08-can-the-extension-save-a-caught-document.md), does that on the live portal. If it fails, point 2 is reopened.

Raised here, decided elsewhere: the human wants to choose where files go and how they are named (carried to [How Documents are named](06-how-documents-are-named.md)), and wants the Batch to move through pages by itself (carried to [How a Batch finds every Document](05-how-a-batch-finds-every-document.md)).
