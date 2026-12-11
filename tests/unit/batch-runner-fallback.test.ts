// @vitest-environment happy-dom
// Spec §7 fallback route, at the runner and card-view seams: a Batch waits for
// the Downloads permission (asked for in the folder page) and for the one-time
// "Ask where to save" warning (answered in the card, so no folder page opens).
import { describe, it, expect } from 'vitest';
import { runBatch, type BatchDeps } from '@/utils/batchRunner';
import { initialView, reduceBatch, type BatchEvent } from '@/utils/batchState';
import type { DocumentResponse } from '@/utils/envelope';
import type { WriteRequest, WriterAccess } from '@/utils/writer';
import { DEFAULT_SUBFOLDER_FORMAT, originalName } from '@/utils/naming';

function oneRowTable(): HTMLTableElement {
  document.body.innerHTML =
    '<table><tbody><tr><td><button data-file="a.pdf"><i class="pi pi-file-pdf"></i></button></td></tr></tbody></table>';
  return document.querySelector('table')!;
}

function harness(access: WriterAccess[]) {
  const h = { writes: [] as WriteRequest[], events: [] as BatchEvent[], folderPagesOpened: 0 };
  let waiting: ((d: DocumentResponse | null) => void) | null = null;
  document.addEventListener('click', (e) => {
    const file = (e.target as Element).closest('button[data-file]')?.getAttribute('data-file');
    if (file) queueMicrotask(() => waiting?.({ kind: 'document', ok: true, fileName: file, content: 'eA==', message: null }));
  });
  const deps: BatchDeps = {
    catcher: { arm: async () => {}, peekLists: async () => [], disarm: async () => {}, awaitDocument: () => new Promise((r) => (waiting = r)), takeLists: () => [], problem: () => new Promise(() => {}) },
    writer: {
      access: async () => (access.length > 1 ? access.shift()! : access[0]!),
      write: async (req) => (h.writes.push(req), { ok: true, name: req.name }),
    },
    naming: originalName,
    subfolderFormat: DEFAULT_SUBFOLDER_FORMAT,
    settle: async () => {},
    wait: async () => {},
    openFolderPage: () => void h.folderPagesOpened++,
    pageTitle: () => 'Pajak Keluaran',
    now: () => new Date(2026, 11, 11, 14, 30),
    address: () => location.href,
    askToContinue: () => new Promise(() => {}),
  };
  const run = async () => {
    await runBatch({ table: oneRowTable(), scope: 'page', signal: new AbortController().signal }, deps, (e) => h.events.push(e));
    return h.events.reduce(reduceBatch, initialView());
  };
  return { h, run };
}

describe('runBatch on the Downloads fallback', () => {
  it('opens the folder page to ask for the permission, then the warning, then saves', async () => {
    const { h, run } = harness([
      { state: 'downloads-permission' },
      { state: 'downloads-warning', folder: 'Downloads/Coretax' },
      { state: 'granted', folder: 'Downloads/Coretax' },
    ]);
    const view = await run();
    expect(h.folderPagesOpened).toBe(1);
    expect(h.events).toContainEqual({ type: 'access-needed', access: { state: 'downloads-warning', folder: 'Downloads/Coretax' } });
    expect(h.writes).toHaveLength(1);
    expect(view).toMatchObject({ phase: 'finished', folder: 'Downloads/Coretax' });
  });

  it('shows only the warning, without a folder page, once the permission is there', async () => {
    const { h, run } = harness([
      { state: 'downloads-warning', folder: 'Downloads/Coretax' },
      { state: 'granted', folder: 'Downloads/Coretax' },
    ]);
    await run();
    expect(h.folderPagesOpened).toBe(0);
    expect(h.writes).toHaveLength(1);
  });
});

describe('card view on the Downloads fallback', () => {
  it('names what is missing', () => {
    const permission = reduceBatch(initialView(), { type: 'access-needed', access: { state: 'downloads-permission' } });
    expect(permission).toMatchObject({ phase: 'access-needed', accessState: 'downloads-permission' });
    expect(permission.accessTitle).toBe(
      'Browser ini tidak mendukung pilih folder; izinkan extension menyimpan lewat Downloads',
    );

    const warning = reduceBatch(permission, { type: 'access-needed', access: { state: 'downloads-warning', folder: 'Downloads/Coretax' } });
    expect(warning).toMatchObject({ accessState: 'downloads-warning', folder: 'Downloads/Coretax' });
    expect(warning.accessTitle).toBe('Matikan "Tanyakan lokasi penyimpanan setiap file sebelum mendownload"');
  });
});
