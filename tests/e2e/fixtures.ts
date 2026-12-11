// Playwright fixtures: the built e2e extension in Playwright's Chromium, with
// the Coretax origin routed to the replica (spec §13).

import { test as base, chromium, type BrowserContext, type Page, type Worker } from '@playwright/test';
import path from 'node:path';
import { createReplica, type Replica, type ReplicaOptions } from '../replica/backend';
import { CORETAX_ORIGIN, routeReplica, type RouteOptions } from '../replica/route';
import { LISTS, type ListKind } from '../replica/site';

/** The e2e build: like the store build, plus test seams and required fallback permissions. */
export const EXTENSION_DIR = path.resolve(process.env.CTD_EXTENSION_DIR ?? '.output/chrome-mv3-e2e');

interface Fixtures {
  /** Backend options for this test, e.g. `test.use({ replicaOptions: { efaktur: { rowCount: 120 } } })`. */
  replicaOptions: ReplicaOptions;
  /** Extra replica pages for this test. */
  replicaRoutes: RouteOptions;
  replica: Replica;
  context: BrowserContext;
  /** The extension's service worker. */
  sw: Worker;
  extensionId: string;
}

export const test = base.extend<Fixtures>({
  replicaOptions: [{}, { option: true }],
  replicaRoutes: [{}, { option: true }],

  replica: async ({ replicaOptions }, use) => {
    await use(createReplica(replicaOptions));
  },

  context: async ({ replica, replicaRoutes }, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium', // new headless; the only way to run extensions headless
      args: [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`],
    });
    await routeReplica(context, replica, replicaRoutes);
    await use(context);
    await context.close();
  },

  page: async ({ context }, use) => {
    const page = context.pages()[0] ?? (await context.newPage());
    await use(page);
  },

  sw: async ({ context }, use) => {
    const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    await use(sw);
  },

  extensionId: async ({ sw }, use) => {
    await use(new URL(sw.url()).host);
  },
});

export const expect = test.expect;

/** Opens a replica Document List through its real Coretax address. */
export async function openList(page: Page, kind: ListKind) {
  await page.goto(CORETAX_ORIGIN + LISTS[kind].pagePath);
}

/**
 * Makes an OPFS directory of the extension origin "the picked folder" (spec §13),
 * through the e2e build's service-worker seam.
 */
export async function seedPickedFolder(sw: Worker, name = 'Picked') {
  await sw.evaluate(async (folder) => {
    await (globalThis as unknown as { ctdTest: { seedOpfsFolder(n: string): Promise<void> } }).ctdTest.seedOpfsFolder(folder);
  }, name);
}

/** Files under the seeded folder, as `{ "<subfolder>": { "<file>": "<first bytes>" } }`. */
export async function readPickedFolder(sw: Worker, name = 'Picked'): Promise<Record<string, Record<string, string>>> {
  return sw.evaluate(async (folder) => {
    type Dir = FileSystemDirectoryHandle & { entries(): AsyncIterable<[string, FileSystemHandle]> };
    const root = (await (await navigator.storage.getDirectory()).getDirectoryHandle(folder)) as Dir;
    const tree: Record<string, Record<string, string>> = {};
    for await (const [subName, sub] of root.entries()) {
      if (sub.kind !== 'directory') continue;
      tree[subName] = {};
      for await (const [fileName, file] of (sub as Dir).entries()) {
        if (file.kind !== 'file') continue;
        const text = await (await (file as FileSystemFileHandle).getFile()).text();
        tree[subName][fileName] = text.slice(0, 8);
      }
    }
    return tree;
  }, name);
}

/** Every entry in the browser's download list. */
export async function browserDownloads(sw: Worker): Promise<unknown[]> {
  return sw.evaluate(async () => {
    const { chrome } = globalThis as unknown as { chrome: { downloads: { search(q: object): Promise<unknown[]> } } };
    return chrome.downloads.search({});
  });
}

/** Opens any routed Coretax path, e.g. a page added through `replicaRoutes`. */
export async function openCoretax(page: Page, pathname: string) {
  await page.goto(CORETAX_ORIGIN + pathname);
}
