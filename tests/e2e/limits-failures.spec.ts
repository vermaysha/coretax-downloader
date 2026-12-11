// Ticket 22 / spec §4 point 4, §6, §11: failed Documents land in the failure
// list and the Batch goes on; five in a row pause it; HTTP 401 stops it with the
// session message; a response that is not the envelope stops it loudly, and the
// copied info holds field names but no values. "Coba lagi yang gagal" fetches
// only the failed Documents again into the same subfolder.
import type { Page } from '@playwright/test';
import type { DocumentOutcome } from '../replica/backend';
import { CORETAX_ORIGIN } from '../replica/route';
import { LISTS, type ListKind } from '../replica/site';
import { expect, openList, readPickedFolder, seedPickedFolder, test } from './fixtures';

const host = (page: Page) => page.locator('ctd-batch-button');
const card = (page: Page) => page.locator('ctd-batch-card');

async function startCurrentPageBatch(page: Page, rows: number) {
  await expect(page.locator('tbody tr')).toHaveCount(rows);
  await host(page).getByRole('button', { name: /Unduh semua PDF/ }).click();
  await host(page).getByRole('radio', { name: 'Halaman ini saja' }).check();
  await host(page).getByRole('button', { name: 'Mulai' }).click();
}

/** Answers by row number (1-based); rows not listed answer with a PDF. */
const byRow = (outcomes: Record<number, (attempt: number) => DocumentOutcome | undefined>) => ({
  onDocument: ({ row, attempt }: { row: { id: string }; attempt: number }) =>
    outcomes[Number(row.id.split('-')[1])]?.(attempt),
});

const fileOf = (kind: ListKind, n: number) => `${LISTS[kind].idPrefix}_${LISTS[kind].idPrefix}-00${n}_1.pdf`;
const downloadsOf = (replica: { requests: { kind: string; body: Record<string, unknown> }[] }) =>
  replica.requests.filter((r) => r.kind === 'download').map((r) => String(r.body.RecordIdentifier));

for (const kind of ['efaktur', 'ebupot'] as const) {
  test.describe(`${kind}: failed Documents`, () => {
    test.use({
      replicaOptions: {
        [kind]: {
          rowCount: 4,
          ...byRow({
            1: (attempt) => (attempt === 1 ? { kind: 'error', message: 'Dokumen sedang diproses' } : undefined),
            3: (attempt) => (attempt === 1 ? { kind: 'empty' } : undefined),
          }),
        },
      },
    });

    test('land in the failure list, the Batch goes on, and the retry fetches only them into the same subfolder', async ({ page, sw, replica }) => {
      await seedPickedFolder(sw);
      await openList(page, kind);
      await startCurrentPageBatch(page, 4);

      await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 30_000 });
      await expect(card(page).getByText(/2 PDF tersimpan di/)).toBeVisible();
      await expect(card(page).getByText('2 gagal:')).toBeVisible();
      await expect(card(page).getByText('Dokumen sedang diproses')).toBeVisible();
      await expect(card(page).getByText('Coretax tidak mengirim dokumen')).toBeVisible();
      // Page and row, plus the server's FileName when a response arrived; no button index for one-PDF rows.
      await expect(card(page).getByText('Halaman 1 · baris 1', { exact: true })).toBeVisible();
      await expect(card(page).getByText(`Halaman 1 · baris 3 · ${fileOf(kind, 3)}`)).toBeVisible();

      const before = await readPickedFolder(sw);
      const [subfolder] = Object.keys(before);
      expect(Object.keys(before[subfolder!]!).sort()).toEqual([fileOf(kind, 2), fileOf(kind, 4)]);

      const p = LISTS[kind].idPrefix;
      replica.requests.length = 0;
      await card(page).getByRole('button', { name: 'Coba lagi yang gagal' }).click();
      await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 30_000 });
      await expect(card(page).getByText(/4 PDF tersimpan di/)).toBeVisible();
      await expect(card(page).getByRole('button', { name: 'Coba lagi yang gagal' })).toHaveCount(0);

      expect(downloadsOf(replica)).toEqual([`${p}-001`, `${p}-003`]);
      const after = await readPickedFolder(sw);
      expect(Object.keys(after)).toEqual([subfolder]);
      expect(Object.keys(after[subfolder!]!).sort()).toEqual([1, 2, 3, 4].map((n) => fileOf(kind, n)));
    });
  });
}

test.describe('five failures in a row', () => {
  test.use({
    replicaOptions: {
      efaktur: {
        rowCount: 7,
        ...byRow(Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, () => ({ kind: 'error', message: `Server sibuk ${n}` })]))),
      },
    },
  });

  test('pause the Batch until "Lanjutkan"', async ({ page, sw, replica }) => {
    await seedPickedFolder(sw);
    await openList(page, 'efaktur');
    await startCurrentPageBatch(page, 7);

    await expect(card(page).getByText('5 dokumen terakhir gagal: Server sibuk 5')).toBeVisible({ timeout: 30_000 });
    // Paused: nothing more is fetched.
    await page.waitForTimeout(1_500);
    expect(downloadsOf(replica)).toHaveLength(5);

    await card(page).getByRole('button', { name: 'Lanjutkan' }).click();
    await expect(card(page).getByText('Batch selesai.')).toBeVisible({ timeout: 30_000 });
    await expect(card(page).getByText(/2 PDF tersimpan di/)).toBeVisible();
    await expect(card(page).getByText('5 gagal:')).toBeVisible();
  });

  test('stop on "Hentikan"', async ({ page, sw, replica }) => {
    await seedPickedFolder(sw);
    await openList(page, 'efaktur');
    await startCurrentPageBatch(page, 7);
    await expect(card(page).getByText(/5 dokumen terakhir gagal/)).toBeVisible({ timeout: 30_000 });
    await card(page).getByRole('button', { name: 'Hentikan' }).click();
    await expect(card(page).getByText('Batch dihentikan.')).toBeVisible();
    expect(downloadsOf(replica)).toHaveLength(5);
  });
});

test.describe('an expired session', () => {
  test.use({ replicaOptions: { efaktur: { rowCount: 4, ...byRow({ 2: () => ({ kind: 'http', status: 401 }) }) } } });

  test('stops the Batch on HTTP 401 with the session message, keeping what was saved', async ({ page, sw, replica }) => {
    await seedPickedFolder(sw);
    await openList(page, 'efaktur');
    await startCurrentPageBatch(page, 4);

    await expect(card(page).getByText('Sesi Coretax berakhir. Silakan login lagi, lalu jalankan ulang.')).toBeVisible({ timeout: 30_000 });
    await expect(card(page).getByText(/1 PDF tersimpan di/)).toBeVisible();
    expect(downloadsOf(replica)).toEqual(['FK-001', 'FK-002']);
    await expect(card(page).getByRole('button', { name: 'Salin info untuk laporan' })).toHaveCount(0);
  });
});

test.describe('a response that is not the envelope', () => {
  test.use({ replicaOptions: { ebupot: { rowCount: 3, ...byRow({ 2: () => ({ kind: 'not-envelope' }) }) } } });

  test('stops loudly; the copied info holds field names but no values', async ({ page, context, sw, replica }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: CORETAX_ORIGIN });
    await seedPickedFolder(sw);
    await openList(page, 'ebupot');
    await startCurrentPageBatch(page, 3);

    await expect(card(page).getByText('Coretax berubah; extension perlu diperbarui')).toBeVisible({ timeout: 30_000 });
    expect(downloadsOf(replica)).toEqual(['BP-001', 'BP-002']);

    await card(page).getByRole('button', { name: 'Salin info untuk laporan' }).click();
    await expect(card(page).getByText('Disalin')).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    const version = await sw.evaluate(
      () => (globalThis as unknown as { chrome: { runtime: { getManifest(): { version: string } } } }).chrome.runtime.getManifest().version,
    );
    expect(copied).toBe(
      [
        `Unduh PDF Massal untuk Coretax ${version}`,
        'Masalah: respons Coretax tidak dikenali',
        `Halaman: ${LISTS.ebupot.pagePath.split('?')[0]}`,
        `Jumlah kolom tabel: ${await page.locator('table thead tr').first().locator('th').count()}`,
        'Nama field respons: data, result',
      ].join('\n'),
    );
    // The replica answered `{ result: 'unexpected', data: [] }`: no value is copied.
    expect(copied).not.toContain('unexpected');
  });
});
