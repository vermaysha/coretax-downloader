# How the extension is distributed

Type: research
Status: resolved
Blocked by: 13 (resolved)

## Question

What does publishing a Chromium MV3 extension on the Chrome Web Store (and, if it applies, Edge Add-ons) require for this one: single-purpose policy, justification for each permission and for an offscreen document used for `BLOBS`, privacy disclosures for handling financial or tax documents, review times, and any policy about extensions that automate or modify a government site. Also what a GitHub-release, load-unpacked distribution needs (packaging, updates). Feeds the decision on where to publish.

Input from [What permissions and privacy the extension states](13-what-permissions-and-privacy-the-extension-states.md): required `storage` + host `https://coretaxdjp.pajak.go.id/*`; optional `downloads`, `offscreen` (reason `BLOBS`); a main-world `XMLHttpRequest` patch; File System Access writes; `PRIVACY.md` exists.

## Answer

Resolved 2026-12-11 by a research subagent. Findings with sources: [research/how-the-extension-is-distributed.md](../research/how-the-extension-is-distributed.md). Gist:

- **Chrome Web Store.**
  - A one-time registration fee plus 2-Step Verification. The amount is not stated in the official docs.
  - Data-usage disclosures and a privacy policy URL are required even for local-only processing. Likely categories: personally identifiable information (NPWP), financial information, website content.
  - Review takes days to weeks, slower for new developers. A single narrow host is not a "broad host" trigger, and no policy names main-world injection as one.
  - Minified code is allowed but slows review (WXT minifies by default).
  - No implied endorsement: use a descriptive name ("... untuk Coretax"), no DJP logo, and a non-affiliation disclaimer.
- **Edge Add-ons.**
  - Free, certification within about 7 business days.
  - The same package works if it has no `update_url` and does not say "Chrome".
  - Stricter: it must not claim to represent a government body, and it asks for test credentials or a reason none can be given.
  - Edge users can also install from the Chrome Web Store.
- **Outside the stores.**
  - A self-hosted `.crx` installs only via enterprise policy on Windows and macOS.
  - "Load unpacked" from a GitHub Release needs Developer mode left on (since Chrome 134, turning it off disables the extension), gets no auto-update, and can be blocked by admins.
- **Brave** installs from the Chrome Web Store; most Brave users will use the `downloads` fallback.
- **Open risks.**
  - Reviewers cannot log in to Coretax.
  - DJP trademark complaints.
  - Under-declaring data categories.
  - Coretax's terms of use on automation not researched.
  - Whether the fee can be paid from Indonesia.
