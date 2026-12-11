// Spec §3 and §11: one Batch button per Document List, in its toolbar; nothing
// on pages without one. No Batch runs in these tests.
import { test, expect, openCoretax, openList } from './fixtures';
import type { Page } from '@playwright/test';

const batchButtons = (page: Page) => page.locator('ctd-batch-button').getByRole('button', { name: /Unduh semua PDF/ });

test.describe('eBupot-like page with a slow first load', () => {
  test.use({ replicaOptions: { ebupot: { rowCount: 5, firstListDelayMs: 1500 } } });

  test('shows the button only once rows have PDF buttons, in the toolbar', async ({ page }) => {
    await openList(page, 'ebupot');
    await expect(page.getByText('Tidak ada data')).toBeVisible();
    await expect(batchButtons(page)).toHaveCount(0);

    await expect(batchButtons(page)).toHaveCount(1);
    await expect(page.locator('.ng-tools ctd-batch-button')).toHaveCount(1);
  });

  test('removes the button when the table goes', async ({ page }) => {
    await openList(page, 'ebupot');
    await expect(batchButtons(page)).toHaveCount(1);

    await page.evaluate(() => document.querySelector('[data-replica-list]')!.closest('nui-grid')!.remove());
    await expect(page.locator('ctd-batch-button')).toHaveCount(0);
  });
});

test.describe('e-Faktur-like page', () => {
  test('opens a popover with scope, summary, Mulai and Batal', async ({ page }) => {
    await openList(page, 'efaktur');
    await batchButtons(page).click();

    const host = page.locator('ctd-batch-button');
    await expect(host.getByRole('radio', { name: 'Semua hasil filter' })).toBeChecked();
    await host.getByRole('radio', { name: 'Halaman ini saja' }).check();
    await expect(host.getByRole('radio', { name: 'Halaman ini saja' })).toBeChecked();
    await expect(host.getByText(/Nama: asli/)).toBeVisible();
    await expect(host.getByRole('button', { name: 'Mulai' })).toBeVisible();

    await host.getByRole('button', { name: 'Batal' }).click();
    await expect(host.getByRole('button', { name: 'Mulai' })).toHaveCount(0);
  });

  test('Mulai does not click any row yet', async ({ page, replica }) => {
    await openList(page, 'efaktur');
    await batchButtons(page).click();
    await page.locator('ctd-batch-button').getByRole('button', { name: 'Mulai' }).click();
    await page.waitForTimeout(500);
    expect(replica.requests.filter((r) => r.kind === 'download')).toEqual([]);
  });
});

test.describe('a page with two Document Lists', () => {
  test.use({ replicaRoutes: { pages: { '/test-portal/id-ID/two-lists': { title: 'Dua Daftar', lists: ['ebupot', 'efaktur'] } } } });

  test('gets one button per list, each in its own toolbar', async ({ page }) => {
    await openCoretax(page, '/test-portal/id-ID/two-lists');
    await expect(batchButtons(page)).toHaveCount(2);
    await expect(page.locator('.ng-tools ctd-batch-button')).toHaveCount(1);
    await expect(page.locator('.p-toolbar ctd-batch-button')).toHaveCount(1);
  });
});

test.describe('a page without a Document List', () => {
  test.use({ replicaRoutes: { pages: { '/test-portal/id-ID/dashboard': { title: 'Dasbor', lists: [] } } } });

  test('shows nothing', async ({ page }) => {
    await openCoretax(page, '/test-portal/id-ID/dashboard');
    await expect(page.locator('html')).toHaveAttribute('data-ctd-content-script', 'ready');
    await page.waitForTimeout(500);
    await expect(page.locator('ctd-batch-button')).toHaveCount(0);
  });
});
