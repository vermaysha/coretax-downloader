import { describe, it, expect } from 'vitest';
import { createReplica } from '../replica/backend';

const EBUPOT_LIST = '/withholdingslipsportal/api/GetMyWithholdingSlip';
const EBUPOT_DOWNLOAD = '/withholdingslipsportal/api/DownloadWithholdingSlips/download-pdf-document';
const EFAKTUR_LIST = '/einvoiceportal/api/outputinvoice/list';
const EFAKTUR_DOWNLOAD = '/einvoiceportal/api/DownloadInvoice/download-invoice-document';

function post(path: string, body: unknown) {
  return { method: 'POST', path, body: JSON.stringify(body) };
}

describe('Coretax replica backend', () => {
  it('serves a list page in the shared envelope, paged by First and Rows', async () => {
    const replica = createReplica({ ebupot: { rowCount: 23 } });

    const res = await replica.handle(post(EBUPOT_LIST, { First: 20, Rows: 10, Filters: [] }));

    expect(res.status).toBe(200);
    const env = JSON.parse(res.body);
    expect(env).toMatchObject({ IsSuccessful: true, IsDownloadFile: false, Content: null });
    expect(Object.keys(env).sort()).toEqual(
      [
        'Content', 'ContentType', 'DocumentId', 'ErrorCode', 'ErrorType', 'Errors', 'FileName',
        'IsDownloadFile', 'IsSuccessful', 'Message', 'Payload', 'SystemException', 'Type',
      ].sort(),
    );
    expect(env.Payload.TotalRecords).toBe(23);
    expect(env.Payload.Data.map((r: { Id: string }) => r.Id)).toEqual(['BP-021', 'BP-022', 'BP-023']);
  });

  it('filters by a "contains" filter on a column and reports the filtered total', async () => {
    const replica = createReplica({ efaktur: { rowCount: 8 } });
    const res = await replica.handle(
      post(EFAKTUR_LIST, { First: 0, Rows: 50, Filters: [{ PropertyName: 'Nama Pembeli', Value: 'cv fiktif', MatchMode: 'contains' }] }),
    );
    const env = JSON.parse(res.body);
    // Names cycle through 4 fictional names: rows 2 and 6 are "CV Fiktif Jaya".
    expect(env.Payload.TotalRecords).toBe(2);
    expect(env.Payload.Data.map((r: { Id: string }) => r.Id)).toEqual(['FK-002', 'FK-006']);
  });

  it('sorts by a column, descending with SortOrder -1', async () => {
    const replica = createReplica({ ebupot: { rowCount: 3 } });
    const res = await replica.handle(post(EBUPOT_LIST, { First: 0, Rows: 10, SortField: 'Penghasilan Bruto', SortOrder: -1, Filters: [] }));
    expect(JSON.parse(res.body).Payload.Data.map((r: { Id: string }) => r.Id)).toEqual(['BP-003', 'BP-002', 'BP-001']);
  });

  it('tells the page its page size', () => {
    expect(createReplica({ efaktur: { pageSize: 2 } }).pageSize('efaktur')).toBe(2);
    expect(createReplica().pageSize('efaktur')).toBe(50);
  });

  it('answers a row download with a Document envelope holding a base64 PDF', async () => {
    const replica = createReplica({ efaktur: { rowCount: 2 } });

    const res = await replica.handle(post(EFAKTUR_DOWNLOAD, { RecordIdentifier: 'FK-002', DocumentIndex: 0 }));

    expect(res.status).toBe(200);
    const env = JSON.parse(res.body);
    expect(env).toMatchObject({
      IsSuccessful: true,
      IsDownloadFile: true,
      ContentType: 'application/pdf',
      FileName: 'FK_FK-002_1.pdf',
    });
    const pdf = Buffer.from(env.Content, 'base64').toString('latin1');
    expect(pdf.startsWith('%PDF-')).toBe(true);
    expect(pdf).toContain('FK-002');
  });

  it('answers a download for an unknown row as a failed envelope', async () => {
    const replica = createReplica();
    const res = await replica.handle(post(EBUPOT_DOWNLOAD, { RecordIdentifier: 'nope', DocumentIndex: 0 }));
    expect(JSON.parse(res.body)).toMatchObject({ IsSuccessful: false, IsDownloadFile: true, Content: null });
  });

  it('answers anything else with 404', async () => {
    const replica = createReplica();
    expect((await replica.handle({ method: 'GET', path: '/elsewhere' })).status).toBe(404);
  });

  it('delays only the first list response, so the page first shows a false empty list', async () => {
    const replica = createReplica({ ebupot: { firstListDelayMs: 1500 } });

    const first = await replica.handle(post(EBUPOT_LIST, { First: 0, Rows: 10 }));
    const second = await replica.handle(post(EBUPOT_LIST, { First: 0, Rows: 10 }));

    expect(first.delayMs).toBe(1500);
    expect(second.delayMs ?? 0).toBe(0);
  });

  it('records every API request so tests can assert what the page asked for', async () => {
    const replica = createReplica();
    await replica.handle(post(EFAKTUR_LIST, { First: 0, Rows: 50 }));
    await replica.handle(post(EFAKTUR_DOWNLOAD, { RecordIdentifier: 'FK-001', DocumentIndex: 0 }));

    expect(replica.requests.map((r) => [r.list, r.kind])).toEqual([
      ['efaktur', 'list'],
      ['efaktur', 'download'],
    ]);
    expect(replica.requests[1]!.body).toEqual({ RecordIdentifier: 'FK-001', DocumentIndex: 0 });
  });

  it('lets a test replace a Document response: error, empty PDF, HTTP 401, not an envelope, slow', async () => {
    const replica = createReplica({
      efaktur: {
        rowCount: 5,
        onDocument: ({ row }) =>
          (({
            'FK-001': { kind: 'error', message: 'Gagal membuat PDF' },
            'FK-002': { kind: 'empty' },
            'FK-003': { kind: 'http', status: 401 },
            'FK-004': { kind: 'not-envelope' },
            'FK-005': { kind: 'ok', delayMs: 2000 },
          }) as const)[row.id],
      },
    });
    const get = (id: string) =>
      replica.handle(post(EFAKTUR_DOWNLOAD, { RecordIdentifier: id, DocumentIndex: 0 }));

    expect(JSON.parse((await get('FK-001')).body)).toMatchObject({
      IsSuccessful: false, IsDownloadFile: true, Message: 'Gagal membuat PDF', Content: null,
    });
    expect(JSON.parse((await get('FK-002')).body)).toMatchObject({ IsSuccessful: true, IsDownloadFile: true, Content: '' });
    expect((await get('FK-003')).status).toBe(401);
    const odd = await get('FK-004');
    expect(odd.status).toBe(200);
    expect(JSON.parse(odd.body)).not.toHaveProperty('IsDownloadFile');
    const slow = await get('FK-005');
    expect(slow.delayMs).toBe(2000);
    expect(JSON.parse(slow.body).IsSuccessful).toBe(true);
  });

  it('can report a TotalRecords that disagrees with the rows', async () => {
    const replica = createReplica({ ebupot: { rowCount: 4, totalRecords: 6 } });
    const env = JSON.parse((await replica.handle(post(EBUPOT_LIST, { First: 0, Rows: 10 }))).body);
    expect(env.Payload.TotalRecords).toBe(6);
    expect(env.Payload.Data).toHaveLength(4);
  });
});
