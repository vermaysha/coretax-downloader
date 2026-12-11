// Main-world script injected by the content script (spec §2, §4).
// Ticket 20 adds the XHR catch and the hold-back of the page's own save.
export default defineUnlistedScript(() => {
  if (import.meta.env.MODE === 'e2e') {
    document.documentElement.dataset.ctdCatcher = 'ready';
  }
});
