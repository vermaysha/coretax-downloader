// Spec §11: the popup reports the Document Lists found on the active tab.
// A popup opened as a page is its own tab, so the e2e build reads the tab to
// report on from `?tab=<id>`.
import { test, expect, openCoretax, openList, seedPickedFolder } from './fixtures';
import type { BrowserContext, Worker } from '@playwright/test';

async function openPopupFor(context: BrowserContext, sw: Worker, extensionId: string) {
  // Runs in the service worker, where `chrome` exists; this file is not typed for it.
  const tabId = await sw.evaluate(async () => {
    const { chrome } = globalThis as unknown as {
      chrome: { tabs: { query(q: { url: string }): Promise<{ id?: number }[]> } };
    };
    return (await chrome.tabs.query({ url: 'https://coretaxdjp.pajak.go.id/*' }))[0]!.id!;
  });
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html?tab=${tabId}`);
  return popup;
}

test.describe('two Document Lists', () => {
  test.use({ replicaRoutes: { pages: { '/test-portal/id-ID/two-lists': { title: 'Dua Daftar', lists: ['ebupot', 'efaktur'] } } } });

  test('lists both, by key', async ({ page, context, sw, extensionId }) => {
    await openCoretax(page, '/test-portal/id-ID/two-lists');
    await expect(page.locator('ctd-batch-button')).toHaveCount(2);

    const popup = await openPopupFor(context, sw, extensionId);
    await expect(popup.getByText('2 Document List terdeteksi di halaman ini')).toBeVisible();
    await expect(popup.getByText('test-portal/two-lists#1')).toBeVisible();
    await expect(popup.getByText('test-portal/two-lists#2')).toBeVisible();
  });
});

test('reports one list on the e-Faktur page', async ({ page, context, sw, extensionId }) => {
  await openList(page, 'efaktur');
  await expect(page.locator('ctd-batch-button')).toHaveCount(1);

  const popup = await openPopupFor(context, sw, extensionId);
  await expect(popup.getByText('1 Document List terdeteksi di halaman ini')).toBeVisible();
  await expect(popup.getByText('e-invoice-portal/output-tax#1')).toBeVisible();
});

test('says no Batch runs in the tab when idle', async ({ page, context, sw, extensionId }) => {
  await openList(page, 'efaktur');
  await expect(page.locator('ctd-batch-button')).toHaveCount(1);

  const popup = await openPopupFor(context, sw, extensionId);
  await expect(popup.getByText('Tidak ada Batch berjalan di tab ini.')).toBeVisible();
  await expect(popup.getByText(/Folder: belum dipilih/)).toBeVisible();
});

test.describe('a running Batch', () => {
  // Slow Documents keep the Batch running while the popup is open.
  test.use({ replicaOptions: { efaktur: { rowCount: 3, onDocument: () => ({ kind: 'ok', delayMs: 1500 }) } } });

  test('is reported with its list and progress', async ({ page, context, sw, extensionId }) => {
    await seedPickedFolder(sw);
    await openList(page, 'efaktur');
    await expect(page.locator('tbody tr')).toHaveCount(3);
    const host = page.locator('ctd-batch-button');
    await host.getByRole('button', { name: /Unduh semua PDF/ }).click();
    await host.getByRole('radio', { name: 'Halaman ini saja' }).check();
    await host.getByRole('button', { name: 'Mulai' }).click();
    await expect(page.locator('ctd-batch-card').getByText(/dari 3 baris/)).toBeVisible();

    const popup = await openPopupFor(context, sw, extensionId);
    await expect(popup.getByText(/Batch berjalan di e-invoice-portal\/output-tax#1/)).toBeVisible();
    await expect(popup.getByText(/Folder: Picked/)).toBeVisible();
  });
});

test.describe('no Document List', () => {
  test.use({ replicaRoutes: { pages: { '/test-portal/id-ID/dashboard': { title: 'Dasbor', lists: [] } } } });

  test('says none was found, without the GitHub suggestion', async ({ page, context, sw, extensionId }) => {
    await openCoretax(page, '/test-portal/id-ID/dashboard');
    await expect(page.locator('html')).toHaveAttribute('data-ctd-content-script', 'ready');

    const popup = await openPopupFor(context, sw, extensionId);
    await expect(popup.getByText('Tidak ada Document List di halaman ini.')).toBeVisible();
    await expect(popup.getByRole('link', { name: 'laporkan di GitHub' })).toHaveCount(0);
  });

  test('suggests a GitHub report when table rows show PDF icons the rule rejects', async ({ page, context, sw, extensionId }) => {
    await openCoretax(page, '/test-portal/id-ID/dashboard');
    await page.evaluate(() => {
      document.body.insertAdjacentHTML(
        'beforeend',
        '<table><tbody><tr><td><a href="#"><i class="pi pi-file-pdf"></i></a></td></tr></tbody></table>',
      );
    });

    const popup = await openPopupFor(context, sw, extensionId);
    await expect(popup.getByText('Tidak ada Document List di halaman ini.')).toBeVisible();
    await expect(popup.getByRole('link', { name: 'laporkan di GitHub' })).toBeVisible();
  });
});
