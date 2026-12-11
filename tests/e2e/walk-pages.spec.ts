// Ticket 21 / spec §5, §11: a Batch over "Semua hasil filter" rewinds to page 1,
// walks every page with next, saves each Document once, ends on the last page,
// checks TotalRecords, and stops when the list changes under it.
import type { Page } from '@playwright/test';
import { fictionalRows } from '../replica/rows';
import { LISTS } from '../replica/site';
import { expect, openCoretax, openList, readPickedFolder, seedPickedFolder, test } from './fixtures';

const host = (page: Page) => page.locator('ctd-batch-button');
const card = (page: Page) => page.locator('ctd-batch-card');
const currentPage = (page: Page) => page.locator('.p-paginator-page.p-highlight');

async function startAllBatch(page: Page, button = host(page)) {
  await button.getByRole('button', { name: /Unduh semua PDF/ }).click();
  await button.getByRole('radio', { name: 'Semua hasil filter' }).check();
  await button.getByRole('button', { name: 'Mulai' }).click();
}

const files = (tree: Record<string, Record<string, string>>) => Object.values(tree).flatMap((f) => Object.keys(f)).sort();

for (const kind of ['ebupot', 'efaktur'] as const) {
  test.describe(`${kind} replica, 3 pages`, () => {
    test.use({ replicaOptions: { [kind]: { rowCount: 6, pageSize: 2 } } });

    test('starting from page 3 saves every Document once and ends on the last page', async ({ page, sw, replica }) => {
      await seedPickedFolder(sw);
      await openList(page, kind);
      await expect(page.locator('tbody tr')).toHaveCount(2);
      for (const to of ['2', '3']) {
        await page.locator('.p-paginator-next').click();
        await expect(currentPage(page)).toHaveText(to);
      }

      await startAllBatch(page);
      await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 60_000 });
      await expect(card(page).getByText(/6 PDF tersimpan di/)).toBeVisible();
      await expect(card(page).getByText(/6 dari 6 baris diproses/)).toBeVisible();
      await expect(card(page).getByText(/Coretax melaporkan/)).toHaveCount(0);
      await expect(currentPage(page)).toHaveText('3');

      const prefix = LISTS[kind].idPrefix;
      const ids = fictionalRows(kind, 6).map((r) => r.id);
      expect(files(await readPickedFolder(sw))).toEqual(ids.map((id) => `${prefix}_${id}_1.pdf`));
      // Each Document fetched exactly once, in list order: e-Faktur's reload after
      // each download kept the Batch on its page.
      expect(replica.requests.filter((r) => r.kind === 'download').map((r) => r.body.RecordIdentifier)).toEqual(ids);
      // The button is back to its idle label.
      await expect(host(page).getByRole('button', { name: /Unduh semua PDF/ })).toBeEnabled();
    });
  });
}

test.describe('a filter changed mid-Batch', () => {
  test.use({
    replicaOptions: {
      efaktur: {
        rowCount: 6,
        pageSize: 2,
        // Hold the second Document so the test can change the filter meanwhile.
        onDocument: ({ row }) => (row.id === 'FK-002' ? { kind: 'ok', delayMs: 3_000 } : undefined),
      },
    },
  });

  test('stops the Batch with a report', async ({ page, sw, replica }) => {
    await seedPickedFolder(sw);
    await openList(page, 'efaktur');
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await startAllBatch(page);

    await expect(card(page).getByText('Sedang: baris 2, dokumen 1')).toBeVisible({ timeout: 30_000 });
    await page.getByLabel('Cari Nama Pembeli').fill('PT');
    await page.getByRole('button', { name: 'Terapkan filter' }).click();

    await expect(card(page).getByText('Batch dihentikan.')).toBeVisible({ timeout: 30_000 });
    await expect(card(page).getByText(/Daftar berubah selama Batch/)).toBeVisible();
    await expect(card(page).getByText(/2 PDF tersimpan di/)).toBeVisible();
    expect(files(await readPickedFolder(sw))).toHaveLength(2);
    expect(replica.requests.filter((r) => r.kind === 'download')).toHaveLength(2);
  });
});

test.describe('TotalRecords that disagrees with the rows', () => {
  test.use({ replicaOptions: { ebupot: { rowCount: 3, totalRecords: 4, } } });

  test('finishes with a warning, not a failure', async ({ page, sw }) => {
    await seedPickedFolder(sw);
    await openList(page, 'ebupot');
    await expect(page.locator('tbody tr')).toHaveCount(3);
    await startAllBatch(page);

    await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 30_000 });
    await expect(card(page).getByText('Coretax melaporkan 4 baris, tetapi 3 baris diproses.')).toBeVisible();
    await expect(card(page).getByText(/3 PDF tersimpan di/)).toBeVisible();
    await expect(card(page).getByText(/gagal:/)).toHaveCount(0);
  });
});

test.describe('the Batch button during a Batch', () => {
  test.use({
    replicaRoutes: { pages: { '/two-lists': { title: 'Dua Daftar', lists: ['ebupot', 'efaktur'] } } },
    replicaOptions: { efaktur: { rowCount: 3, onDocument: () => ({ kind: 'ok', delayMs: 800 }) } },
  });

  test('shows the count on its list and disables the other Batch buttons', async ({ page, sw }) => {
    await seedPickedFolder(sw);
    await openCoretax(page, '/two-lists');
    await expect(host(page)).toHaveCount(2);
    const [ebupot, efaktur] = [host(page).nth(0), host(page).nth(1)];

    await startAllBatch(page, efaktur);
    await expect(efaktur.getByRole('button', { name: /⏳ \d+\/3/ })).toBeVisible({ timeout: 10_000 });
    await expect(ebupot.getByRole('button', { name: /Unduh semua PDF/ })).toBeDisabled();

    await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 30_000 });
    await expect(ebupot.getByRole('button', { name: /Unduh semua PDF/ })).toBeEnabled();
    await expect(efaktur.getByRole('button', { name: /Unduh semua PDF/ })).toBeVisible();
  });
});
