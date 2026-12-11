// Checks that the replica behaves like the live portal observations (issue 01),
// so later tickets can rely on it. No Batch is involved here.
import { test, expect, openList } from './fixtures';

const rowPdfButtons = (page: import('@playwright/test').Page) =>
  page.locator('table tbody tr button:has(.pi-file-pdf)');

test.describe('eBupot-like page', () => {
  test.use({ replicaOptions: { ebupot: { rowCount: 23, firstListDelayMs: 1500 } } });

  test('shows a false empty list first, then pages through rows of 10', async ({ page, replica }) => {
    await openList(page, 'ebupot');
    await expect(page.getByText('Tidak ada data')).toBeVisible();
    await expect(page.locator('.p-datatable-loading-overlay')).toHaveCount(0);

    await expect(rowPdfButtons(page)).toHaveCount(10);
    await expect(page.locator('.p-paginator-prev')).toHaveClass(/p-disabled/);

    await page.locator('.p-paginator-next').click();
    await page.locator('.p-paginator-next').click();
    await expect(page.locator('.p-paginator-page.p-highlight')).toHaveText('3');
    await expect(rowPdfButtons(page)).toHaveCount(3);
    await expect(page.locator('.p-paginator-next')).toBeDisabled();
    expect(replica.requests.filter((r) => r.kind === 'list').map((r) => r.body.First)).toEqual([0, 10, 20]);
  });

  test('saves a clicked Document through a synthetic click, without reloading the list', async ({ page, replica }) => {
    await openList(page, 'ebupot');
    await expect(rowPdfButtons(page)).toHaveCount(10);

    const download = page.waitForEvent('download');
    await rowPdfButtons(page).first().click();
    expect((await download).suggestedFilename()).toBe('BP_BP-001_1.pdf');
    expect(replica.requests.map((r) => r.kind)).toEqual(['list', 'download']);
  });

  test('has a red PDF export button in the toolbar, outside the table body', async ({ page }) => {
    await openList(page, 'ebupot');
    await expect(page.locator('.ng-tools button:has(.pi-file-pdf)')).toHaveCount(1);
  });
});

test.describe('e-Faktur-like page', () => {
  test.use({ replicaOptions: { efaktur: { rowCount: 120, listDelayMs: 300 } } });

  test('reloads the list after each download and stays on the same page', async ({ page, replica }) => {
    await openList(page, 'efaktur');
    await expect(rowPdfButtons(page)).toHaveCount(50);
    await page.locator('.p-paginator-next').click();
    await expect(page.locator('.p-paginator-page.p-highlight')).toHaveText('2');
    await expect(page.locator('.p-datatable-loading-overlay')).toHaveCount(0);

    const download = page.waitForEvent('download');
    await rowPdfButtons(page).nth(4).click();
    expect((await download).suggestedFilename()).toBe('FK_FK-055_1.pdf');

    await expect(page.locator('.p-datatable-loading-overlay')).toHaveCount(1);
    await expect(page.locator('.p-datatable-loading-overlay')).toHaveCount(0);
    await expect(page.locator('.p-paginator-page.p-highlight')).toHaveText('2');
    expect(replica.requests.map((r) => r.kind)).toEqual(['list', 'list', 'download', 'list']);
    expect(replica.requests.at(-1)!.body.First).toBe(50);
  });

  test('puts Edit and Cancel buttons beside each PDF button', async ({ page }) => {
    await openList(page, 'efaktur');
    const row = page.locator('table tbody tr').first();
    await expect(row.locator('#EditButton .pi-pencil')).toHaveCount(1);
    await expect(row.locator('#DownloadButton .pi-file-pdf')).toHaveCount(1);
    await expect(row.locator('#CancelButton .pi-stop-circle')).toHaveCount(1);
  });
});
