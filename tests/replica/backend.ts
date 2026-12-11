// Fake Coretax backend for the replica (spec §13). Pure: no Playwright, no DOM,
// so it is unit-tested on its own and driven by the e2e route handler.
// All data is fictional.

import { envelope } from './envelope';
import { fictionalPdf, toBase64 } from './pdf';
import { fictionalRows, type ReplicaRow } from './rows';
import { LISTS, type ListKind } from './site';

/** What the replica answers to one Document request. Default: `{ kind: 'ok' }`. */
export type DocumentOutcome =
  | { kind: 'ok'; delayMs?: number }
  | { kind: 'error'; message: string; delayMs?: number }
  | { kind: 'empty'; delayMs?: number }
  | { kind: 'http'; status: number; delayMs?: number }
  | { kind: 'not-envelope'; delayMs?: number };

export interface DocumentRequest {
  row: ReplicaRow;
  /** Index of the PDF button within the row. */
  index: number;
  /** 1 for the first request for this Document, 2 for the next, ... */
  attempt: number;
}

export interface ListOptions {
  /** Rows per page in the page's paginator. Default: the list's own (eBupot 10, e-Faktur 50). */
  pageSize?: number;
  /** Rows generated when `rows` is not given. Default 3. */
  rowCount?: number;
  rows?: ReplicaRow[];
  /** Delay of the first list response only: the page shows a false empty list meanwhile. */
  firstListDelayMs?: number;
  /** Delay of every later list response. */
  listDelayMs?: number;
  /** Reported TotalRecords; default the number of rows matching the filter. */
  totalRecords?: number;
  /** Replaces the answer to a Document request; `undefined` means the default. */
  onDocument?: (req: DocumentRequest) => DocumentOutcome | undefined;
}

export type ReplicaOptions = Partial<Record<ListKind, ListOptions>>;

export interface ReplicaRequest {
  method: string;
  /** URL path, without origin or query. */
  path: string;
  body?: string | null;
}

export interface ReplicaResponse {
  status: number;
  contentType: string;
  body: string;
  /** How long the route handler waits before answering. */
  delayMs?: number;
}

export interface LoggedRequest {
  list: ListKind;
  kind: 'list' | 'download';
  body: Record<string, unknown>;
}

interface ListState {
  options: ListOptions;
  rows: ReplicaRow[];
  listCalls: number;
  attempts: Map<string, number>;
}

export function createReplica(options: ReplicaOptions = {}) {
  const lists = new Map<ListKind, ListState>();
  for (const kind of Object.keys(LISTS) as ListKind[]) {
    const o = options[kind] ?? {};
    lists.set(kind, {
      options: o,
      rows: o.rows ?? fictionalRows(kind, o.rowCount ?? 3),
      listCalls: 0,
      attempts: new Map(),
    });
  }
  const requests: LoggedRequest[] = [];

  function listResponse(kind: ListKind, body: Record<string, unknown>): ReplicaResponse {
    const state = lists.get(kind)!;
    const first = Number(body.First ?? 0);
    const size = Number(body.Rows ?? LISTS[kind].pageSize);
    const matching = sortRows(filterRows(state.rows, body.Filters), body.SortField, body.SortOrder);
    const data = matching.slice(first, first + size).map(toListItem);
    const total = state.options.totalRecords ?? matching.length;
    state.listCalls += 1;
    const delayMs =
      state.listCalls === 1 ? state.options.firstListDelayMs : state.options.listDelayMs;
    return { ...json(200, envelope({ Payload: { TotalRecords: total, Data: data } })), delayMs };
  }

  function downloadResponse(kind: ListKind, body: Record<string, unknown>): ReplicaResponse {
    const state = lists.get(kind)!;
    const id = String(body.RecordIdentifier ?? '');
    const index = Number(body.DocumentIndex ?? 0);
    const row = state.rows.find((r) => r.id === id);
    const buttons = row?.pdfButtons ?? ['enabled'];
    if (!row || index < 0 || index >= buttons.length) {
      return json(200, failed('Dokumen tidak ditemukan'));
    }
    const key = `${id}#${index}`;
    const attempt = (state.attempts.get(key) ?? 0) + 1;
    state.attempts.set(key, attempt);

    const outcome = state.options.onDocument?.({ row, index, attempt }) ?? { kind: 'ok' };
    const delayMs = outcome.delayMs;
    switch (outcome.kind) {
      case 'error':
        return { ...json(200, failed(outcome.message)), delayMs };
      case 'empty':
        return { ...json(200, document(kind, row, index, '')), delayMs };
      case 'http':
        return { status: outcome.status, contentType: 'text/plain', body: '', delayMs };
      case 'not-envelope':
        return { ...json(200, { result: 'unexpected', data: [] }), delayMs };
      case 'ok': {
        const pdf = toBase64(fictionalPdf(`${row.id} dokumen ${index + 1}`));
        return { ...json(200, document(kind, row, index, pdf)), delayMs };
      }
    }
  }

  async function handle(req: ReplicaRequest): Promise<ReplicaResponse> {
    for (const kind of Object.keys(LISTS) as ListKind[]) {
      const site = LISTS[kind];
      if (req.method !== 'POST') continue;
      if (req.path === site.listApi) {
        const body = parseBody(req.body);
        requests.push({ list: kind, kind: 'list', body });
        return listResponse(kind, body);
      }
      if (req.path === site.downloadApi) {
        const body = parseBody(req.body);
        requests.push({ list: kind, kind: 'download', body });
        return downloadResponse(kind, body);
      }
    }
    return { status: 404, contentType: 'text/plain', body: 'Not found in replica' };
  }

  /** Rows per page the page's paginator uses for a list. */
  const pageSize = (kind: ListKind) => lists.get(kind)!.options.pageSize ?? LISTS[kind].pageSize;

  return { handle, requests, pageSize };
}

/** Coretax-style `Filters: [{PropertyName, Value, MatchMode: 'contains'}]` on cell text, case-insensitive. */
function filterRows(rows: ReplicaRow[], filters: unknown): ReplicaRow[] {
  if (!Array.isArray(filters)) return rows;
  return filters.reduce<ReplicaRow[]>((kept, f: { PropertyName?: unknown; Value?: unknown }) => {
    const value = String(f?.Value ?? '').toLowerCase();
    if (!value) return kept;
    return kept.filter((r) => (r.cells[String(f.PropertyName)] ?? '').toLowerCase().includes(value));
  }, rows);
}

function sortRows(rows: ReplicaRow[], field: unknown, order: unknown): ReplicaRow[] {
  if (typeof field !== 'string' || !field) return rows;
  const sign = order === -1 ? -1 : 1;
  return [...rows].sort((a, b) => sign * (a.cells[field] ?? '').localeCompare(b.cells[field] ?? '', 'id', { numeric: true }));
}

export type Replica = ReturnType<typeof createReplica>;

function toListItem(row: ReplicaRow) {
  return { Id: row.id, Cells: row.cells, PdfButtons: row.pdfButtons ?? ['enabled'] };
}

function document(kind: ListKind, row: ReplicaRow, index: number, content: string) {
  return envelope({
    IsDownloadFile: true,
    Content: content,
    FileName: `${LISTS[kind].idPrefix}_${row.id}_${index + 1}.pdf`,
    ContentType: 'application/pdf',
    DocumentId: `${row.id}-${index + 1}`,
  });
}

function failed(message: string) {
  return envelope({ IsSuccessful: false, IsDownloadFile: true, Message: message });
}

function parseBody(body: string | null | undefined): Record<string, unknown> {
  if (!body) return {};
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function json(status: number, value: unknown): ReplicaResponse {
  return { status, contentType: 'application/json', body: JSON.stringify(value) };
}
