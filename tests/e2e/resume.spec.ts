// Spec §10: a Batch cut by a reload can be resumed from the same
// Document List; it ends with every Document saved once, in one subfolder, with
// one report for the whole Batch. A changed filter or total offers only
// "Mulai baru", with the reason.
import type { Page } from '@playwright/test';
import { fictionalRows } from '../replica/rows';
import { LISTS } from '../replica/site';
import type { ReplicaOptions } from '../replica/backend';
import { expect, openList, readPickedFolder, seedPickedFolder, test } from './fixtures';
import { openPopupFor } from './popup';

const host = (page: Page) => page.locator('ctd-batch-button');
const card = (page: Page) => page.locator('ctd-batch-card');
const currentPage = (page: Page) => page.locator('.p-paginator-page.p-highlight');

const efaktur: NonNullable<ReplicaOptions['efaktur']> = {
  rowCount: 6,
  pageSize: 2,
  // Slow Documents leave time to reload in the middle of the Batch.
  onDocument: () => ({ kind: 'ok', delayMs: 400 }),
};

/** Starts a Batch over every filtered row and reloads the tab once 3 PDFs are saved. */
async function cutBatchByReload(page: Page): Promise<string[]> {
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.type());
    void dialog.accept();
  });
  await openList(page, 'efaktur');
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await host(page).getByRole('button', { name: /Unduh semua PDF/ }).click();
  await host(page).getByRole('radio', { name: 'Semua hasil filter' }).check();
  await host(page).getByRole('button', { name: 'Mulai' }).click();
  await expect(card(page).getByText('✓ 3 tersimpan')).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(page.locator('tbody tr')).toHaveCount(2);
  return dialogs;
}

const files = (tree: Record<string, Record<string, string>>) => Object.values(tree).flatMap((f) => Object.keys(f)).sort();

test.describe('a Batch cut by a reload', () => {
  test.use({ replicaOptions: { efaktur } });

  test('asks before leaving, then resumes and saves every Document once, in one subfolder', async ({ page, sw }) => {
    await seedPickedFolder(sw);
    const dialogs = await cutBatchByReload(page);
    expect(dialogs).toEqual(['beforeunload']);
    await expect(card(page)).toHaveCount(0);

    await host(page).getByRole('button', { name: /Unduh semua PDF/ }).click();
    const resume = host(page).getByRole('button', { name: /^Lanjutkan Batch sebelumnya \(\d dari 6\)$/ });
    await expect(resume).toBeVisible();
    await expect(host(page).getByRole('button', { name: 'Mulai baru' })).toBeVisible();
    await resume.click();

    await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 60_000 });
    await expect(card(page).getByText(/6 PDF tersimpan di/)).toBeVisible();
    await expect(card(page).getByText(/6 dari 6 baris diproses/)).toBeVisible();
    await expect(currentPage(page)).toHaveText('3');

    const tree = await readPickedFolder(sw);
    expect(Object.keys(tree)).toHaveLength(1);
    const prefix = LISTS.efaktur.idPrefix;
    expect(files(tree)).toEqual(fictionalRows('efaktur', 6).map((r) => `${prefix}_${r.id}_1.pdf`));

    // A finished Batch leaves no record: the popover offers a plain start again.
    await card(page).getByRole('button', { name: 'Tutup' }).click();
    await host(page).getByRole('button', { name: /Unduh semua PDF/ }).click();
    await expect(host(page).getByRole('button', { name: 'Mulai', exact: true })).toBeVisible();
    await expect(host(page).getByRole('button', { name: /Lanjutkan Batch sebelumnya/ })).toHaveCount(0);
  });

  test('"Mulai baru" forgets the record and starts a new Batch in a new subfolder', async ({ page, sw }) => {
    await seedPickedFolder(sw);
    await cutBatchByReload(page);
    await host(page).getByRole('button', { name: /Unduh semua PDF/ }).click();
    await host(page).getByRole('button', { name: 'Mulai baru' }).click();
    await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 60_000 });
    await expect(card(page).getByText(/6 PDF tersimpan di/)).toBeVisible();
  });
});

test.describe('a list that changed since the cut', () => {
  test.use({ replicaOptions: { efaktur } });

  test('a different filter offers only "Mulai baru", with the reason', async ({ page, sw }) => {
    await seedPickedFolder(sw);
    await cutBatchByReload(page);
    await page.getByLabel('Cari Nama Pembeli').fill('PT');
    await page.getByRole('button', { name: 'Terapkan filter' }).click();

    await host(page).getByRole('button', { name: /Unduh semua PDF/ }).click();
    await expect(host(page).getByText('Filter atau jumlah data berbeda dari Batch sebelumnya')).toBeVisible();
    await expect(host(page).getByRole('button', { name: /Lanjutkan Batch sebelumnya/ })).toHaveCount(0);
    await expect(host(page).getByRole('button', { name: 'Mulai baru' })).toBeVisible();
  });
});

test.describe('a total that changed since the cut', () => {
  // Its own options object: the test changes TotalRecords mid-test.
  test.use({ replicaOptions: { efaktur: { ...efaktur } } });

  test('a different total offers only "Mulai baru", with the reason', async ({ page, sw, replicaOptions }) => {
    await seedPickedFolder(sw);
    replicaOptions.efaktur!.totalRecords = 6;
    const dialogs: string[] = [];
    page.on('dialog', (d) => void d.accept().then(() => dialogs.push(d.type())));
    await openList(page, 'efaktur');
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await host(page).getByRole('button', { name: /Unduh semua PDF/ }).click();
    await host(page).getByRole('radio', { name: 'Semua hasil filter' }).check();
    await host(page).getByRole('button', { name: 'Mulai' }).click();
    await expect(card(page).getByText('✓ 3 tersimpan')).toBeVisible({ timeout: 30_000 });
    // A new invoice arrives before the reload.
    replicaOptions.efaktur!.totalRecords = 7;
    await page.reload();
    await expect(page.locator('tbody tr')).toHaveCount(2);

    await host(page).getByRole('button', { name: /Unduh semua PDF/ }).click();
    await expect(host(page).getByText('Filter atau jumlah data berbeda dari Batch sebelumnya')).toBeVisible();
    await expect(host(page).getByRole('button', { name: /Lanjutkan Batch sebelumnya/ })).toHaveCount(0);
    await expect(host(page).getByRole('button', { name: 'Mulai baru' })).toBeVisible();
  });
});

test.describe('a stopped Batch whose failures were retried', () => {
  test.use({
    replicaOptions: {
      efaktur: {
        ...efaktur,
        // Row 1 fails once; the retry fetches it.
        onDocument: ({ row, attempt }) =>
          row.id.endsWith('-001') && attempt === 1 ? { kind: 'error', message: 'Server sibuk' } : { kind: 'ok', delayMs: 400 },
      },
    },
  });

  test('keeps the fixed failure out of the resumed Batch, and the popup offers the resume', async ({ page, context, sw, extensionId }) => {
    await seedPickedFolder(sw);
    await openList(page, 'efaktur');
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await host(page).getByRole('button', { name: /Unduh semua PDF/ }).click();
    await host(page).getByRole('radio', { name: 'Semua hasil filter' }).check();
    await host(page).getByRole('button', { name: 'Mulai' }).click();
    await expect(card(page).getByText('✓ 2 tersimpan')).toBeVisible({ timeout: 30_000 });
    await card(page).getByRole('button', { name: 'Hentikan' }).click();
    await expect(card(page).getByText('Batch dihentikan.')).toBeVisible();
    await expect(card(page).getByText('1 gagal:')).toBeVisible();

    // The retry turns back to page 1 and waits for the list to settle around the
    // Document: about 5 s, so it needs more than the default expect timeout.
    await card(page).getByRole('button', { name: 'Coba lagi yang gagal' }).click();
    await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 30_000 });
    await expect(card(page).getByRole('button', { name: 'Coba lagi yang gagal' })).toHaveCount(0);
    await card(page).getByRole('button', { name: 'Tutup' }).click();

    const popup = await openPopupFor(context, sw, extensionId);
    await expect(popup.getByText(/Batch sebelumnya bisa dilanjutkan \(\d dari 6\)/)).toBeVisible();
    await expect(popup.getByText(/tombol "Unduh semua PDF"/)).toBeVisible();
    await popup.close();

    await host(page).getByRole('button', { name: /Unduh semua PDF/ }).click();
    await host(page).getByRole('button', { name: /^Lanjutkan Batch sebelumnya/ }).click();
    await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 60_000 });
    await expect(card(page).getByText(/6 PDF tersimpan di/)).toBeVisible();
    await expect(card(page).getByText(/gagal:/)).toHaveCount(0);
    expect(files(await readPickedFolder(sw))).toHaveLength(6);
  });
});
