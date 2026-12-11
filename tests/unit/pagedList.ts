// A fake paged Document List with a PrimeNG-like paginator, plus fakes for the
// catcher and writer at their seams, shared by the Batch walk and resume tests.
import type { BatchDeps, ListSeen } from '@/utils/batchRunner';
import type { BatchEvent } from '@/utils/batchState';
import type { DocumentResponse } from '@/utils/envelope';
import type { WriteRequest } from '@/utils/writer';
import { DEFAULT_SUBFOLDER_FORMAT, originalName } from '@/utils/naming';

export type Rows = (string | null)[][];

export interface FakeList {
  table: HTMLTableElement;
  /** 0-based page now showing. */
  page(): number;
  /** Paginator clicks, in order. */
  clicks: ('prev' | 'next')[];
  /** Simulates a list response the Batch did not cause, or a reload. */
  load(change?: { query?: string; first?: number; source?: string; totalRecords?: number }): void;
}

export interface Harness {
  deps: BatchDeps;
  writes: WriteRequest[];
  events: BatchEvent[];
  list: FakeList;
  address: string;
}

/**
 * A paged list: `pages[p]` holds the rows of page p, each row its PDF buttons as
 * file names. Every page move answers with a list response, as Coretax does.
 */
export function harness(pages: Rows[], options: { startPage?: number; totalRecords?: number | null; lastList?: boolean } = {}): Harness {
  document.body.innerHTML = '';
  const container = document.createElement('div');
  container.className = 'p-datatable';
  container.innerHTML = '<table><thead><tr><th>AKSI</th></tr></thead><tbody></tbody></table><div class="p-paginator"></div>';
  document.body.append(container);
  const table = container.querySelector('table')!;
  const size = Math.max(...pages.map((p) => p.length));
  const total = options.totalRecords === undefined ? pages.flat().length : options.totalRecords;
  const lists: ListSeen[] = [];
  let page = options.startPage ?? 0;
  const clicks: ('prev' | 'next')[] = [];

  function render() {
    table.tBodies[0]!.innerHTML = pages[page]!
      .map(
        (buttons) =>
          `<tr><td>${buttons
            .map((f) => `<button ${f === null ? 'disabled' : `data-file="${f}"`}><i class="pi pi-file-pdf"></i></button>`)
            .join('')}</td></tr>`,
      )
      .join('');
    const first = page === 0;
    const last = page === pages.length - 1;
    container.querySelector('.p-paginator')!.innerHTML =
      `<button class="p-paginator-prev${first ? ' p-disabled' : ''}" ${first ? 'disabled' : ''}></button>` +
      `<span class="p-paginator-pages"><button class="p-paginator-page p-highlight">${page + 1}</button></span>` +
      `<button class="p-paginator-next${last ? ' p-disabled' : ''}" ${last ? 'disabled' : ''}></button>`;
  }
  function load(change: { query?: string; first?: number; source?: string; totalRecords?: number } = {}) {
    lists.push({
      source: change.source ?? '/api/list',
      totalRecords: change.totalRecords ?? total ?? 0,
      query: change.query ?? 'q',
      first: change.first ?? page * size,
    });
  }
  container.addEventListener('click', (e) => {
    const target = e.target as Element;
    const move = target.closest('.p-paginator-prev') ? -1 : target.closest('.p-paginator-next') ? 1 : 0;
    if (!move || (target as HTMLButtonElement).disabled) return;
    clicks.push(move < 0 ? 'prev' : 'next');
    page += move;
    render();
    load();
  });
  render();
  if (options.lastList !== false && total !== null) load();

  let waiting: ((d: DocumentResponse | null) => void) | null = null;
  document.addEventListener('click', (e) => {
    const button = (e.target as Element).closest('button[data-file]');
    if (!button) return;
    const file = button.getAttribute('data-file')!;
    queueMicrotask(() => waiting?.({ kind: 'document', ok: true, fileName: file, content: btoa(file), message: null }));
  });

  const h: Harness = {
    writes: [],
    events: [],
    address: 'https://coretaxdjp.pajak.go.id/e-invoice-portal/id-ID/output-tax',
    list: { table, page: () => page, clicks, load },
    deps: undefined!,
  };
  h.deps = {
    catcher: {
      arm: async () => {},
      peekLists: async () => [],
      disarm: async () => {},
      awaitDocument: () => new Promise((resolve) => (waiting = resolve)),
      takeLists: () => lists.splice(0),
      problem: () => new Promise(() => {}),
    },
    writer: {
      access: async () => ({ state: 'granted', folder: 'Coretax' }),
      write: async (req) => {
        h.writes.push(req);
        return { ok: true, name: req.name };
      },
    },
    naming: originalName,
    subfolderFormat: DEFAULT_SUBFOLDER_FORMAT,
    settle: async () => {},
    wait: async () => {},
    openFolderPage: () => {},
    pageTitle: () => 'Pajak Keluaran',
    now: () => new Date(2026, 11, 11, 14, 30),
    address: () => h.address,
    askToContinue: () => new Promise(() => {}),
  };
  return h;
}
