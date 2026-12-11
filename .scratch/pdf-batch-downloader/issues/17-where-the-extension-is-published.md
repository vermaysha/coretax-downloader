# Where the extension is published

Type: grilling
Status: resolved
Blocked by: 14 (resolved)

## Question

Using [How the extension is distributed](14-how-the-extension-is-distributed.md), decide:
- where the first release is published: Chrome Web Store, Edge Add-ons, GitHub Releases for "Load unpacked", or a mix;
- under which publisher account;
- the listing name and the non-affiliation disclaimer;
- which data categories are declared;
- whether the store build ships unminified or links its source;
- what reviewers are told, given they cannot log in to Coretax (for example a demo video or a local replica page);
- whether Coretax's terms of use need checking before publishing.

## Answer

Resolved 2026-12-11 by grilling with the human ("Ya semua OK"), on the facts in [How the extension is distributed](14-how-the-extension-is-distributed.md).

1. **Two stages.**
   - **v0.x (beta):** a zip on GitHub Releases for "Load unpacked", for the human and early testers, with no store review.
   - **v1.0:** the Chrome Web Store, which serves Chrome, Brave and Edge users. Edge Add-ons is deferred until someone asks.
2. **Account and licence.**
   - The public repo lives on the human's GitHub account, and the Chrome Web Store publisher is the human's own developer account.
   - The licence is MIT.
   - Before v1.0 the human registers as a CWS developer and checks that payment works from Indonesia.
3. **Name and disclaimer.**
   - **Name:** "Unduh PDF Massal untuk Coretax".
   - **Icon:** its own, with no DJP or Coretax logo.
   - **Disclaimer:** "Extension ini tidak dibuat, tidak berafiliasi dengan, dan tidak didukung oleh Direktorat Jenderal Pajak." It appears in the store description, the README and the popup footer.
4. **Declared data categories.** Personally identifiable information (NPWP), financial information, and website content. Each comes with the certifications that data is not sold, not transferred, and used only for the single purpose. Over-declaring is preferred to a mismatch finding.
5. **The store build is unminified**, and the listing links the matching GitHub tag.
6. **Reviewer notes** in "Test instructions": Coretax needs a real taxpayer login with OTP, so no test account can be given. Instead, a short video of the extension on the Coretax replica (from the end-to-end tests), steps to run those tests, and the source link.
7. **Coretax terms of use.** Before the first public release (v0.x included) the maintainer reads the Coretax and DJP terms on automation and third-party tools. If they forbid it, publishing is held and revisited. This is a release-checklist item, not a blocker for the spec.
