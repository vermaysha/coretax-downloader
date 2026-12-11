// Spec §4: the shared Coretax envelope. Fixtures are hand-made and fictional.
import { describe, it, expect } from 'vitest';
import { classifyResponse, envelopeFieldNames, judgeAnswer } from '@/utils/envelope';

const shared = {
  IsSuccessful: true,
  Message: null,
  ErrorType: null,
  Payload: null,
  Errors: null,
  IsDownloadFile: false,
  Content: null,
  FileName: null,
  ContentType: null,
  Type: null,
  ErrorCode: null,
  DocumentId: null,
  SystemException: null,
};

describe('classifyResponse', () => {
  it('accepts a successful Document response', () => {
    const body = { ...shared, IsDownloadFile: true, Content: 'JVBERi0=', FileName: 'FK_001.pdf', ContentType: 'application/pdf' };
    expect(classifyResponse(body)).toEqual({ kind: 'document', ok: true, fileName: 'FK_001.pdf', content: 'JVBERi0=', message: null });
  });

  it('marks a Document response without content as failed', () => {
    const body = { ...shared, IsDownloadFile: true, Content: '', FileName: 'FK_001.pdf' };
    expect(classifyResponse(body)).toMatchObject({ kind: 'document', ok: false });
  });

  it('marks IsSuccessful false as failed and keeps the server message', () => {
    const body = { ...shared, IsSuccessful: false, IsDownloadFile: true, Message: 'Dokumen tidak tersedia' };
    expect(classifyResponse(body)).toEqual({
      kind: 'document',
      ok: false,
      fileName: null,
      content: null,
      message: 'Dokumen tidak tersedia',
    });
  });

  it('reads TotalRecords from a list response', () => {
    const body = { ...shared, Payload: { TotalRecords: 37, Data: [] } };
    expect(classifyResponse(body)).toEqual({ kind: 'list', totalRecords: 37 });
  });

  it('calls any other envelope "other"', () => {
    expect(classifyResponse({ ...shared, Payload: { Something: 1 } })).toEqual({ kind: 'other' });
  });

  it('rejects bodies that are not the shared envelope', () => {
    expect(classifyResponse(null)).toBeNull();
    expect(classifyResponse('text')).toBeNull();
    expect(classifyResponse([shared])).toBeNull();
    expect(classifyResponse({ result: 'unexpected', data: [] })).toBeNull();
    const { DocumentId: _dropped, ...missingOne } = shared;
    expect(classifyResponse({ ...missingOne, IsDownloadFile: true, Content: 'JVBERi0=' })).toBeNull();
    expect(classifyResponse({ ...shared, IsDownloadFile: 'true' })).toBeNull();
    expect(classifyResponse({ ...shared, IsSuccessful: 1 })).toBeNull();
  });
});

describe('envelopeFieldNames', () => {
  it('lists the field names of a body, never its values', () => {
    expect(envelopeFieldNames({ b: 'secret', a: 1 })).toEqual(['a', 'b']);
    expect(envelopeFieldNames('secret')).toEqual([]);
  });
});

// Spec §4 point 4, §6: the answer to the clicked Document, or to a list request,
// decides between a Document, an expired session and an unrecognised shape.
describe('judgeAnswer', () => {
  const document = { ...shared, IsDownloadFile: true, Content: 'JVBERi0=', FileName: 'a.pdf' };

  it('passes a Document response through', () => {
    expect(judgeAnswer(200, { json: document }, 'document')).toMatchObject({ kind: 'document', ok: true, fileName: 'a.pdf' });
    expect(judgeAnswer(500, { json: { ...document, IsSuccessful: false, Message: 'x' } }, 'document')).toMatchObject({ kind: 'document', ok: false, message: 'x' });
  });

  it('calls HTTP 401 or 403 on a Document or list request an expired session', () => {
    for (const role of ['document', 'list'] as const) {
      expect(judgeAnswer(401, { notJson: true }, role)).toEqual({ kind: 'session', detail: 'HTTP 401' });
      expect(judgeAnswer(403, { json: document }, role)).toEqual({ kind: 'session', detail: 'HTTP 403' });
    }
  });

  it('calls an answer that is not JSON (a login page) an expired session', () => {
    expect(judgeAnswer(200, { notJson: true }, 'document')).toEqual({ kind: 'session', detail: 'bukan JSON' });
    expect(judgeAnswer(200, { notJson: true }, 'list')).toEqual({ kind: 'session', detail: 'bukan JSON' });
  });

  it('fails the Document, without stopping, on a server error page or a broken connection', () => {
    expect(judgeAnswer(502, { notJson: true }, 'document')).toMatchObject({ kind: 'document', ok: false, message: 'HTTP 502' });
    expect(judgeAnswer(0, { notJson: true }, 'document')).toMatchObject({ kind: 'document', ok: false, message: 'Koneksi ke Coretax gagal' });
  });

  it('reports JSON that is not the envelope by its field names only', () => {
    const answer = judgeAnswer(200, { json: { result: 'secret-value', data: [1] } }, 'document');
    expect(answer).toEqual({ kind: 'unrecognised', fields: ['data', 'result'] });
    expect(JSON.stringify(answer)).not.toContain('secret-value');
    expect(judgeAnswer(200, { json: [1, 2] }, 'list')).toEqual({ kind: 'unrecognised', fields: [] });
  });

  it('leaves other envelopes alone: not the answer this click waits for', () => {
    expect(judgeAnswer(200, { json: shared }, 'document')).toBeNull();
    expect(judgeAnswer(200, { json: { ...shared, Payload: { TotalRecords: 3 } } }, 'list')).toBeNull();
    expect(judgeAnswer(500, { notJson: true }, 'list')).toBeNull();
  });
});
