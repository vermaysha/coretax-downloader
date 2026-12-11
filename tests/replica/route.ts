// Routes every request for the Coretax origin to the replica, so the content
// script matches as on the real site while nothing reaches real Coretax.

import type { BrowserContext, Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Replica } from './backend';
import { APP_PATH, PAGES, renderPage, type ReplicaPage } from './pages';

export const CORETAX_ORIGIN = 'https://coretaxdjp.pajak.go.id';

const APP_JS = readFileSync(fileURLToPath(new URL('./app.js', import.meta.url)), 'utf8');

export interface RouteOptions {
  /** Extra pages keyed by path, added to (or replacing) the built-in ones. */
  pages?: Record<string, ReplicaPage>;
}

export async function routeReplica(context: BrowserContext, replica: Replica, options: RouteOptions = {}) {
  const pages = { ...PAGES, ...options.pages };

  await context.route(`${CORETAX_ORIGIN}/**`, async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (request.method() === 'GET' && pages[url.pathname]) {
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: renderPage(pages[url.pathname]!, replica.pageSize) });
    }
    if (request.method() === 'GET' && url.pathname === APP_PATH) {
      return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: APP_JS });
    }

    const res = await replica.handle({ method: request.method(), path: url.pathname, body: request.postData() });
    if (res.delayMs) await new Promise((r) => setTimeout(r, res.delayMs));
    // The page may have navigated away while the response was delayed.
    await route.fulfill({ status: res.status, contentType: res.contentType, body: res.body }).catch(() => {});
  });
}
