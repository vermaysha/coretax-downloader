// HTML of the replica pages. Each page holds one or more Document Lists, rendered
// in the browser by app.js from the config embedded here.

import { LISTS, type ListKind, type ListSite } from './site';

export interface ReplicaPage {
  /** Page heading and document title. */
  title: string;
  /** The Document Lists on the page, top to bottom. */
  lists: ListKind[];
}

/** Built-in pages, keyed by path. Tests may add more through the route options. */
export const PAGES: Record<string, ReplicaPage> = Object.fromEntries(
  (Object.keys(LISTS) as ListKind[]).map((kind) => [
    LISTS[kind].pagePath,
    { title: LISTS[kind].title, lists: [kind] },
  ]),
);

/** Config handed to app.js in the page. */
export interface ClientList extends ListSite {
  kind: ListKind;
}

export const APP_PATH = '/__replica__/app.js';

/** `pageSize` overrides a list's rows per page (see `ListOptions.pageSize`). */
export function renderPage(page: ReplicaPage, pageSize: (kind: ListKind) => number = (kind) => LISTS[kind].pageSize): string {
  const lists: ClientList[] = page.lists.map((kind) => ({ kind, ...LISTS[kind], pageSize: pageSize(kind) }));
  const config = JSON.stringify({ title: page.title, lists }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>${escapeHtml(page.title)} - Coretax (replika)</title>
<style>
  body { font: 14px/1.4 system-ui, sans-serif; margin: 16px; }
  .replica-banner { background: #fffbe6; border: 1px solid #e6c200; padding: 4px 8px; margin-bottom: 8px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; }
  .p-datatable { position: relative; margin-bottom: 24px; }
  .p-datatable-loading-overlay { position: absolute; inset: 0; background: rgba(255,255,255,.6); }
  .p-disabled { opacity: .5; }
  .p-highlight { font-weight: bold; }
  .p-toast { position: fixed; top: 8px; right: 8px; background: #fdd; padding: 8px; }
</style>
</head>
<body>
<div class="replica-banner">Replika uji, data fiktif. Bukan Coretax.</div>
<h1>${escapeHtml(page.title)}</h1>
<div id="replica-root"></div>
<script>window.__REPLICA__ = ${config};</script>
<script src="${APP_PATH}"></script>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
