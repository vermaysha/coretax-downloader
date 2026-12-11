// Spec §4: the shared Coretax envelope. Fixtures are hand-made and fictional.
import { describe, it, expect } from 'vitest';
import { classifyResponse, envelopeFieldNames } from '@/utils/envelope';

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
