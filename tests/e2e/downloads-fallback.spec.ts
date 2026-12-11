// Ticket 23 / spec §7 fallback: where the browser has no folder picker, a
// current-page Batch saves through chrome.downloads into
// Downloads/Coretax/<Batch subfolder>/, after a one-time "Ask where to save"
// warning in the card. The e2e build has the downloads/offscreen permissions
// already (Playwright cannot answer permissions.request), so the permission
// step itself is on the manual checklist.
import type { Page } from '@playwright/test';
import { fictionalRows } from '../replica/rows';
import { LISTS } from '../replica/site';
import {
  browserDownloads,
  expect,
  hideFolderPicker,
  openList,
  readDownloadFolder,
  readPickedFolder,
  seedPickedFolder,
  test,
} from './fixtures';

const host = (page: Page) => page.locator('ctd-batch-button');
const card = (page: Page) => page.locator('ctd-batch-card');
const warning = (page: Page) => card(page).getByRole('dialog', { name: /Tanyakan lokasi penyimpanan/ });

async function startCurrentPageBatch(page: Page) {
  await host(page).getByRole('button', { name: /Unduh semua PDF/ }).click();
  await host(page).getByRole('radio', { name: 'Halaman ini saja' }).check();
  await host(page).getByRole('button', { name: 'Mulai' }).click();
}

const kind = 'efaktur' as const;
const prefix = LISTS[kind].idPrefix;
const subfolderPattern = `${LISTS[kind].title} \\d{4}-\\d{2}-\\d{2} \\d{2}\\.\\d{2}`;

test.describe('without a folder picker', () => {
  test.use({ realDownloads: true, replicaOptions: { [kind]: { rows: fictionalRows(kind, 2) } } });

  test('saves the current page into Downloads/Coretax/<subfolder>/ after a one-time warning', async ({
    page,
    sw,
    downloadDir,
  }) => {
    await hideFolderPicker(sw);
    const pageDownloads: string[] = [];
    page.on('download', (d) => pageDownloads.push(d.suggestedFilename()));

    await openList(page, kind);
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await startCurrentPageBatch(page);

    // The warning asks once; nothing is fetched before it is answered.
    await expect(warning(page)).toBeVisible();
    await warning(page).getByRole('button', { name: 'Sudah dimatikan, mulai' }).click();
    await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 30_000 });
    await expect(card(page).getByText(/2 PDF tersimpan di/)).toBeVisible();
    await expect(card(page).getByText(/Downloads\/Coretax\//)).toBeVisible();
    await expect(card(page).getByRole('button', { name: 'Buka folder' })).toBeVisible();

    const files = readDownloadFolder(downloadDir);
    const names = Object.keys(files).sort();
    expect(names).toHaveLength(2);
    expect(names[0]).toMatch(new RegExp(`^Coretax/${subfolderPattern}/${prefix}_${prefix}-001_1\\.pdf$`));
    expect(names[1]).toMatch(new RegExp(`^Coretax/${subfolderPattern}/${prefix}_${prefix}-002_1\\.pdf$`));
    expect(Object.values(files)).toEqual(['%PDF-1.4', '%PDF-1.4']);
    // The page's own save stayed held back; only the extension's two saves are listed.
    expect(pageDownloads).toEqual([]);
    expect(await browserDownloads(sw)).toHaveLength(2);

    // A second Batch does not warn again.
    await card(page).getByRole('button', { name: 'Tutup' }).click();
    await startCurrentPageBatch(page);
    await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 30_000 });
    await expect(warning(page)).toHaveCount(0);
    expect(Object.keys(readDownloadFolder(downloadDir))).toHaveLength(4);
  });

  test('"Batal" in the warning stops the Batch and asks again next time', async ({ page, sw, replica }) => {
    await hideFolderPicker(sw);
    await openList(page, kind);
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await startCurrentPageBatch(page);
    await warning(page).getByRole('button', { name: 'Batal' }).click();
    await expect(card(page).getByText('Batch dihentikan.')).toBeVisible();
    expect(replica.requests.filter((r) => r.kind === 'download')).toEqual([]);

    await card(page).getByRole('button', { name: 'Tutup' }).click();
    await startCurrentPageBatch(page);
    await expect(warning(page)).toBeVisible();
  });

  test('the folder page offers saving through Downloads instead of a picker', async ({ page, sw, extensionId }) => {
    await hideFolderPicker(sw);
    await page.goto(`chrome-extension://${extensionId}/folder.html`);
    await expect(page.getByText('Browser ini tidak mendukung pilih folder')).toBeVisible();
    // The e2e build has the permission already.
    await expect(page.getByText('Izin Downloads sudah diberikan')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pilih folder' })).toHaveCount(0);
  });
});

test.describe('with a folder picker', () => {
  test.use({ replicaOptions: { [kind]: { rows: fictionalRows(kind, 2) } } });

  test('never shows the Downloads warning or uses downloads', async ({ page, sw, extensionId }) => {
    await seedPickedFolder(sw);
    await openList(page, kind);
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await startCurrentPageBatch(page);
    await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 30_000 });
    await expect(warning(page)).toHaveCount(0);
    await expect(card(page).getByRole('button', { name: 'Buka folder' })).toHaveCount(0);
    expect(Object.values(await readPickedFolder(sw)).flatMap(Object.keys)).toHaveLength(2);
    expect(await browserDownloads(sw)).toEqual([]);

    await page.goto(`chrome-extension://${extensionId}/folder.html`);
    await expect(page.getByRole('button', { name: /Pilih folder|Ganti folder/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Downloads/ })).toHaveCount(0);
  });
});
