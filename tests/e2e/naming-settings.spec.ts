// Spec §8, §9, §11: naming and folder settings edited in the popup
// drive the next Batch, survive a reload, and reset to defaults keeping the folder.
import type { Page } from '@playwright/test';
import { expect, openList, readPickedFolder, seedPickedFolder, test } from './fixtures';
import { openPopupFor } from './popup';

async function startCurrentPageBatch(page: Page) {
  const host = page.locator('ctd-batch-button');
  await host.getByRole('button', { name: /Unduh semua PDF/ }).click();
  await host.getByRole('radio', { name: 'Halaman ini saja' }).check();
  await host.getByRole('button', { name: 'Mulai' }).click();
  await expect(page.locator('ctd-batch-card').getByText('Batch selesai.')).toBeVisible({ timeout: 30_000 });
}

/** Mode "per kolom" with Nama Pembeli then Nomor Faktur Pajak, ordered with the arrows. */
async function pickTwoColumns(popup: Page) {
  await popup.getByRole('radio', { name: 'Per kolom' }).check();
  await popup.getByRole('checkbox', { name: 'Nomor Faktur Pajak' }).check();
  await popup.getByRole('checkbox', { name: 'Nama Pembeli' }).check();
  await popup.getByRole('button', { name: 'Naikkan Nama Pembeli' }).click();
}

test.describe('naming settings', () => {
  test.use({ replicaOptions: { efaktur: { rowCount: 2 } } });

  test('two picked columns name the files of the next Batch', async ({ page, context, sw, extensionId }) => {
    await seedPickedFolder(sw);
    await openList(page, 'efaktur');
    await expect(page.locator('tbody tr')).toHaveCount(2);

    const popup = await openPopupFor(context, sw, extensionId);
    await pickTwoColumns(popup);
    await popup.getByLabel('Pemisah').selectOption('-');
    await expect(popup.getByTestId('preview')).toHaveText('PT Contoh Makmur-FK9000001.pdf');
    await popup.getByLabel('Subfolder per Batch').fill('{judul halaman}');

    // The popover summary follows the settings.
    await page.locator('ctd-batch-button').getByRole('button', { name: /Unduh semua PDF/ }).click();
    await expect(page.locator('ctd-batch-button').getByText(/Nama: per kolom/)).toBeVisible();
    await page.locator('ctd-batch-button').getByRole('button', { name: 'Batal' }).click();

    await startCurrentPageBatch(page);
    expect(await readPickedFolder(sw)).toEqual({
      'Pajak Keluaran': {
        'PT Contoh Makmur-FK9000001.pdf': '%PDF-1.4',
        'CV Fiktif Jaya-FK9000002.pdf': '%PDF-1.4',
      },
    });
  });

  test('settings survive a reload', async ({ page, context, sw, extensionId }) => {
    await openList(page, 'efaktur');
    await expect(page.locator('tbody tr')).toHaveCount(2);
    const popup = await openPopupFor(context, sw, extensionId);
    await pickTwoColumns(popup);
    await popup.getByLabel('Subfolder per Batch').fill('{tanggal} {judul halaman}');
    await popup.getByLabel('Folder induk di Downloads').fill('Pajak Saya');
    await expect(popup.getByTestId('preview')).toHaveText('PT Contoh Makmur_FK9000001.pdf');

    await popup.reload();
    await expect(popup.getByRole('radio', { name: 'Per kolom' })).toBeChecked();
    await expect(popup.getByRole('checkbox', { name: 'Nama Pembeli' })).toBeChecked();
    await expect(popup.getByRole('checkbox', { name: 'Nomor Faktur Pajak' })).toBeChecked();
    await expect(popup.getByRole('checkbox', { name: 'DPP' })).not.toBeChecked();
    await expect(popup.getByTestId('preview')).toHaveText('PT Contoh Makmur_FK9000001.pdf');
    await expect(popup.getByLabel('Subfolder per Batch')).toHaveValue('{tanggal} {judul halaman}');
    await expect(popup.getByLabel('Folder induk di Downloads')).toHaveValue('Pajak Saya');
  });

  test('reset restores the defaults and keeps the folder', async ({ page, context, sw, extensionId }) => {
    await seedPickedFolder(sw);
    await openList(page, 'efaktur');
    await expect(page.locator('tbody tr')).toHaveCount(2);
    const popup = await openPopupFor(context, sw, extensionId);
    await pickTwoColumns(popup);
    await popup.getByLabel('Folder induk di Downloads').fill('Pajak Saya');

    await popup.getByRole('button', { name: 'Kembalikan semua setelan ke bawaan' }).click();
    await popup.getByRole('button', { name: 'Ya, kembalikan' }).click();

    await expect(popup.getByRole('radio', { name: 'Asli (dari Coretax)' })).toBeChecked();
    await expect(popup.getByLabel('Subfolder per Batch')).toHaveValue('{judul halaman} {tanggal} {jam}');
    await expect(popup.getByLabel('Folder induk di Downloads')).toHaveValue('Coretax');
    await expect(popup.getByText(/Folder: Picked/)).toBeVisible();
    await popup.reload();
    await expect(popup.getByRole('radio', { name: 'Asli (dari Coretax)' })).toBeChecked();

    await startCurrentPageBatch(page);
    const files = Object.values(await readPickedFolder(sw)).flatMap((f) => Object.keys(f));
    expect(files.sort()).toEqual(['FK_FK-001_1.pdf', 'FK_FK-002_1.pdf']);
  });

  test('reset asks first and can be cancelled', async ({ page, context, sw, extensionId }) => {
    await openList(page, 'efaktur');
    await expect(page.locator('tbody tr')).toHaveCount(2);
    const popup = await openPopupFor(context, sw, extensionId);
    await popup.getByRole('radio', { name: 'Per kolom' }).check();

    await popup.getByRole('button', { name: 'Kembalikan semua setelan ke bawaan' }).click();
    await popup.getByRole('button', { name: 'Batal' }).click();
    await expect(popup.getByRole('radio', { name: 'Per kolom' })).toBeChecked();
  });
});

test.describe('eBupot cells with a hidden column label', () => {
  test.use({ replicaOptions: { ebupot: { rowCount: 2 } } });

  test('name files by the cell value only, without the label', async ({ page, context, sw, extensionId }) => {
    await seedPickedFolder(sw);
    await openList(page, 'ebupot');
    await expect(page.locator('tbody tr')).toHaveCount(2);

    const popup = await openPopupFor(context, sw, extensionId);
    await popup.getByRole('radio', { name: 'Per kolom' }).check();
    await popup.getByRole('checkbox', { name: 'Nomor Bukti Potong' }).check();
    await expect(popup.getByTestId('preview')).toHaveText('BP9000001.pdf');
    await popup.getByLabel('Subfolder per Batch').fill('{judul halaman}');

    await startCurrentPageBatch(page);
    expect(await readPickedFolder(sw)).toEqual({
      'Bukti Potong Saya': { 'BP9000001.pdf': '%PDF-1.4', 'BP9000002.pdf': '%PDF-1.4' },
    });
  });
});
