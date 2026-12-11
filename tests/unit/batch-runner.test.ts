// @vitest-environment happy-dom
// Spec §3–§5, §7, §11 for a current-page Batch: one Document at a time, rows
// without a Document reported, access checked at the start, and the card's
// view built from the runner's events. Catcher and writer are fakes at their
// seams (the page's XHR and the service worker).
import { describe, it, expect } from 'vitest';
import { runBatch, type BatchDeps } from '@/utils/batchRunner';
import { failureLabel, initialView, reduceBatch, type BatchEvent } from '@/utils/batchState';
import type { DocumentResponse } from '@/utils/envelope';
import type { WriteRequest, WriterAccess } from '@/utils/writer';
import { columnNaming, DEFAULT_SUBFOLDER_FORMAT, originalName } from '@/utils/naming';

/** A Document List: each row lists its PDF buttons as file names, `null` = disabled. */
function table(rows: (string | null)[][]): HTMLTableElement {
  document.body.innerHTML = '';
  const t = document.createElement('table');
  t.innerHTML = `<thead><tr><th>AKSI</th><th>Nomor</th></tr></thead><tbody>${rows
    .map(
      (buttons, i) =>
        `<tr><td><button class="edit"><i class="pi pi-pencil"></i></button>${buttons
          .map((f) => `<button ${f === null ? 'disabled' : `data-file="${f}"`}><i class="pi pi-file-pdf"></i></button>`)
          .join('')}</td><td>NO-${i + 1}</td></tr>`,
    )
    .join('')}</tbody>`;
  document.body.append(t);
  return t;
}

interface Harness {
  deps: BatchDeps;
  writes: WriteRequest[];
  events: BatchEvent[];
  folderPagesOpened: number;
  armed: boolean[];
}

function harness(options: { access?: WriterAccess[]; respond?: (file: string) => DocumentResponse | null } = {}): Harness {
  const access = [...(options.access ?? [{ state: 'granted', folder: 'Coretax' }])];
  const h: Harness = { writes: [], events: [], folderPagesOpened: 0, armed: [], deps: undefined! };
  let waiting: ((d: DocumentResponse | null) => void) | null = null;
  let armed = false;

  // The page: a PDF button click answers with its Document response.
  document.addEventListener('click', (e) => {
    const button = (e.target as Element).closest('button[data-file]');
    if (!button || !armed) return;
    const file = button.getAttribute('data-file')!;
    const response =
      options.respond?.(file) ?? { kind: 'document', ok: true, fileName: file, content: btoa(file), message: null };
    queueMicrotask(() => waiting?.(response));
  });

  h.deps = {
    catcher: {
      arm: async () => void h.armed.push((armed = true)),
      disarm: async () => void h.armed.push((armed = false)),
      awaitDocument: () => new Promise((resolve) => (waiting = resolve)),
      takeLists: () => [],
      peekLists: async () => [],
      problem: () => new Promise(() => {}),
    },
    writer: {
      access: async () => (access.length > 1 ? access.shift()! : access[0]!),
      write: async (req) => {
        h.writes.push(req);
        return { ok: true, name: req.name };
      },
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
  return h;
}

async function run(h: Harness, t: HTMLTableElement, signal = new AbortController().signal) {
  await runBatch({ table: t, scope: 'page', signal }, h.deps, (e) => h.events.push(e));
  return h.events.reduce(reduceBatch, initialView());
}

describe('runBatch on the current page', () => {
  it('saves each Document once, in row order, into one subfolder', async () => {
    const h = harness();
    const view = await run(h, table([['FK_1.pdf'], [null], ['FK_3a.pdf', 'FK_3b.pdf'], []]));

    expect(h.writes.map((w) => w.name)).toEqual(['FK_1.pdf', 'FK_3a.pdf', 'FK_3b.pdf']);
    expect(new Set(h.writes.map((w) => w.subfolder))).toEqual(new Set(['Pajak Keluaran 2026-12-11 14.30']));
    expect(h.writes[0]!.base64).toBe(btoa('FK_1.pdf'));
    expect(view).toMatchObject({
      phase: 'finished',
      total: 4,
      processed: 4,
      folder: 'Coretax',
      subfolder: 'Pajak Keluaran 2026-12-11 14.30',
      counts: { saved: 3, failed: 0, noDocument: 2, duplicate: 0 },
    });
  });

  it('names Documents "per kolom" from the clicked row', async () => {
    const h = harness();
    h.deps.naming = columnNaming({ columns: ['Nomor'], separator: '_' });
    const view = await run(h, table([['FK_1.pdf'], ['FK_2.pdf']]));
    expect(h.writes.map((w) => w.name)).toEqual(['NO-1.pdf', 'NO-2.pdf']);
    expect(view.nameFallbacks).toEqual([]);
  });

  it('reports each Document that fell back to its original name, and why', async () => {
    const h = harness();
    h.deps.naming = columnNaming({ columns: ['Nomor', 'NPWP'], separator: '_' });
    const view = await run(h, table([['FK_1.pdf']]));
    expect(h.writes.map((w) => w.name)).toEqual(['FK_1.pdf']);
    expect(view.nameFallbacks).toEqual([{ page: 1, row: 1, document: 1, pdfButtons: 1, fileName: 'FK_1.pdf', reason: 'kolom "NPWP" tidak ada lagi' }]);
  });

  it('holds the catcher armed only during the Batch', async () => {
    const h = harness();
    await run(h, table([['a.pdf']]));
    expect(h.armed).toEqual([true, false]);
  });

  it('never clicks Edit or Cancel buttons', async () => {
    const h = harness();
    const t = table([['a.pdf']]);
    let editClicks = 0;
    t.querySelector('button.edit')!.addEventListener('click', () => editClicks++);
    await run(h, t);
    expect(editClicks).toBe(0);
  });

  it('lists a failed Document with its row and the server message, then goes on', async () => {
    const h = harness({
      respond: (file) =>
        file === 'bad.pdf' ? { kind: 'document', ok: false, fileName: null, content: null, message: 'Dokumen tidak tersedia' } : null,
    });
    const view = await run(h, table([['bad.pdf'], ['good.pdf']]));

    expect(h.writes.map((w) => w.name)).toEqual(['good.pdf']);
    expect(view.counts).toMatchObject({ saved: 1, failed: 1 });
    expect(view.failures).toEqual([{ page: 1, row: 1, document: 1, pdfButtons: 1, reason: 'Dokumen tidak tersedia' }]);
  });

  it("keeps the server's FileName with a failure when a response arrived, and the row's PDF button count", async () => {
    const h = harness({
      respond: (file) => (file === 'bad.pdf' ? { kind: 'document', ok: false, fileName: 'FK-7.pdf', content: null, message: null } : null),
    });
    const view = await run(h, table([['a.pdf', 'bad.pdf']]));
    expect(view.failures).toEqual([
      { page: 1, row: 1, document: 2, pdfButtons: 2, fileName: 'FK-7.pdf', reason: 'Coretax tidak mengirim dokumen' },
    ]);
  });

  it('skips a Document whose FileName was already saved in this Batch', async () => {
    const h = harness();
    const view = await run(h, table([['same.pdf'], ['same.pdf']]));
    expect(h.writes).toHaveLength(1);
    expect(view.counts).toMatchObject({ saved: 1, duplicate: 1 });
  });

  it('stops before the next Document when the user presses Hentikan', async () => {
    const h = harness();
    const controller = new AbortController();
    h.deps.writer.write = async (req) => {
      h.writes.push(req);
      controller.abort();
      return { ok: true, name: req.name };
    };
    const view = await run(h, table([['a.pdf'], ['b.pdf']]), controller.signal);
    expect(h.writes).toHaveLength(1);
    expect(view).toMatchObject({ phase: 'stopped', processed: 1 });
    expect(h.armed.at(-1)).toBe(false);
  });
});

describe('runBatch without folder access', () => {
  it('asks for a folder, opens the folder page, and starts once access is back', async () => {
    const h = harness({ access: [{ state: 'none' }, { state: 'none' }, { state: 'granted', folder: 'Coretax' }] });
    const views: string[] = [];
    await runBatch({ table: table([['a.pdf']]), scope: 'page', signal: new AbortController().signal }, h.deps, (e) => {
      h.events.push(e);
      views.push(h.events.reduce(reduceBatch, initialView()).phase);
    });

    expect(h.folderPagesOpened).toBe(1);
    expect(h.events).toContainEqual({ type: 'access-needed', access: { state: 'none' } });
    expect(views).toContain('access-needed');
    expect(h.writes).toHaveLength(1);
  });

  it('says "Akses folder diperlukan" when the folder lost its permission', async () => {
    const h = harness({ access: [{ state: 'prompt', folder: 'Coretax' }, { state: 'granted', folder: 'Coretax' }] });
    await run(h, table([['a.pdf']]));
    const view = reduceBatch(initialView(), { type: 'access-needed', access: { state: 'prompt', folder: 'Coretax' } });
    expect(view.accessTitle).toBe('Akses folder diperlukan');
    expect(reduceBatch(initialView(), { type: 'access-needed', access: { state: 'none' } }).accessTitle).toBe('Pilih folder dulu');
    expect(h.folderPagesOpened).toBe(1);
  });

  it('does not touch the page when stopped while waiting for access', async () => {
    const h = harness({ access: [{ state: 'none' }] });
    const controller = new AbortController();
    h.deps.wait = async () => controller.abort();
    const view = await run(h, table([['a.pdf']]), controller.signal);
    expect(h.armed).toEqual([]);
    expect(view.phase).toBe('stopped');
  });
});

describe('failureLabel (end report)', () => {
  it('names page, row and the server FileName', () => {
    expect(failureLabel({ page: 2, row: 3, document: 1, pdfButtons: 1, fileName: 'FK-7.pdf', reason: 'x' })).toBe('Halaman 2 · baris 3 · FK-7.pdf');
  });

  it('names the PDF button only when the row has more than one', () => {
    expect(failureLabel({ page: 1, row: 4, document: 2, pdfButtons: 2, reason: 'waktu habis' })).toBe('Halaman 1 · baris 4 · PDF ke-2');
    expect(failureLabel({ page: 1, row: 4, document: 1, reason: 'waktu habis' })).toBe('Halaman 1 · baris 4');
  });
});
