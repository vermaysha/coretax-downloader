// Ticket 20 / spec §4, §7, §8, §11: a current-page Batch writes one PDF per
// Document, named by FileName, into one subfolder of the picked folder (an OPFS
// directory here), with nothing in the browser's download list. The page's own
// save is held back during the Batch only.
import type { Page } from '@playwright/test';
import { fictionalRows } from '../replica/rows';
import { LISTS, type ListKind } from '../replica/site';
import { browserDownloads, expect, openList, readPickedFolder, seedPickedFolder, test } from './fixtures';

const host = (page: Page) => page.locator('ctd-batch-button');
const card = (page: Page) => page.locator('ctd-batch-card');

async function startCurrentPageBatch(page: Page) {
  await host(page).getByRole('button', { name: /Unduh semua PDF/ }).click();
  await host(page).getByRole('radio', { name: 'Halaman ini saja' }).check();
  await host(page).getByRole('button', { name: 'Mulai' }).click();
}

/** Three rows with one Document each, then a row with none and a row with a disabled button. */
function rowsFor(kind: ListKind) {
  const rows = fictionalRows(kind, 5);
  rows[3]!.pdfButtons = [];
  rows[4]!.pdfButtons = ['disabled'];
  return rows;
}

for (const kind of ['ebupot', 'efaktur'] as const) {
  test.describe(`${kind} replica`, () => {
    test.use({ replicaOptions: { [kind]: { rows: rowsFor(kind) } } });

    test('saves the current page into one subfolder, without downloads', async ({ page, sw, replica }) => {
      await seedPickedFolder(sw);
      const pageDownloads: string[] = [];
      page.on('download', (d) => pageDownloads.push(d.suggestedFilename()));

      await openList(page, kind);
      await expect(page.locator('tbody tr')).toHaveCount(5);
      await startCurrentPageBatch(page);

      await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 30_000 });
      await expect(card(page).getByText(/3 PDF tersimpan di/)).toBeVisible();
      await expect(card(page).getByText(/5 dari 5 baris diproses · 2 tanpa dokumen/)).toBeVisible();

      const prefix = LISTS[kind].idPrefix;
      const tree = await readPickedFolder(sw);
      const subfolders = Object.keys(tree);
      expect(subfolders).toHaveLength(1);
      expect(subfolders[0]).toMatch(new RegExp(`^${LISTS[kind].title} \\d{4}-\\d{2}-\\d{2} \\d{2}\\.\\d{2}$`));
      expect(tree[subfolders[0]!]).toEqual({
        [`${prefix}_${prefix}-001_1.pdf`]: '%PDF-1.4',
        [`${prefix}_${prefix}-002_1.pdf`]: '%PDF-1.4',
        [`${prefix}_${prefix}-003_1.pdf`]: '%PDF-1.4',
      });
      expect(replica.requests.filter((r) => r.kind === 'download')).toHaveLength(3);

      // The page's own save never fired, and nothing reached the download list.
      expect(pageDownloads).toEqual([]);
      expect(await browserDownloads(sw)).toEqual([]);

      // After the Batch the page saves as Coretax made it.
      await card(page).getByRole('button', { name: 'Tutup' }).click();
      await expect(card(page)).toHaveCount(0);
      const download = page.waitForEvent('download');
      await page.locator('tbody tr').first().locator('button:has(.pi-file-pdf)').click();
      expect((await download).suggestedFilename()).toBe(`${prefix}_${prefix}-001_1.pdf`);
    });
  });
}

test.describe('without a picked folder', () => {
  test.use({ replicaOptions: { efaktur: { rowCount: 2 } } });

  test('asks for a folder, opens the folder page, then runs once access is back', async ({ page, context, sw, extensionId }) => {
    await openList(page, 'efaktur');
    await expect(page.locator('tbody tr')).toHaveCount(2);

    const folderPage = context.waitForEvent('page', (p) => p.url().startsWith(`chrome-extension://${extensionId}/folder.html`));
    await startCurrentPageBatch(page);
    await expect(card(page).getByText('Pilih folder dulu')).toBeVisible();
    await expect((await folderPage).getByRole('button', { name: 'Pilih folder' })).toBeVisible();

    await seedPickedFolder(sw);
    await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 30_000 });
    const tree = await readPickedFolder(sw);
    expect(Object.values(tree).flatMap((files) => Object.keys(files))).toHaveLength(2);
  });

  test('can be cancelled while waiting for access', async ({ page, replica }) => {
    await openList(page, 'efaktur');
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await startCurrentPageBatch(page);
    await card(page).getByRole('button', { name: 'Batal' }).click();
    await expect(card(page).getByText('Batch dihentikan.')).toBeVisible();
    expect(replica.requests.filter((r) => r.kind === 'download')).toEqual([]);
  });
});

test.describe('popover folder summary', () => {
  test('shows "belum dipilih" until a folder is picked, then its name', async ({ page, sw }) => {
    await openList(page, 'efaktur');
    const button = host(page).getByRole('button', { name: /Unduh semua PDF/ });
    await button.click();
    await expect(host(page).getByText(/Folder: belum dipilih/)).toBeVisible();
    await button.click();

    await seedPickedFolder(sw, 'Coretax PDF');
    await button.click();
    await expect(host(page).getByText(/Folder: Coretax PDF/)).toBeVisible();
  });
});
