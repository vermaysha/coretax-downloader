// Spec §9: the Document List key shared by settings and Batch records.
import { describe, expect, it } from 'vitest';
import { documentListKey } from '@/utils/documentListKey';

describe('documentListKey', () => {
  it('drops the locale segment and numbers the list from 1', () => {
    expect(documentListKey('https://coretaxdjp.pajak.go.id/e-invoice-portal/id-ID/output-tax', 0)).toBe(
      'e-invoice-portal/output-tax#1',
    );
  });

  it('ignores query and hash', () => {
    expect(
      documentListKey('https://coretaxdjp.pajak.go.id/withholding-slips-portal/en-US/my-withholding-slips?x=1#top', 1),
    ).toBe('withholding-slips-portal/my-withholding-slips#2');
  });

  it('gives the same key whatever the locale', () => {
    const id = documentListKey('https://coretaxdjp.pajak.go.id/e-invoice-portal/id-ID/input-tax', 0);
    const en = documentListKey('https://coretaxdjp.pajak.go.id/e-invoice-portal/en-US/input-tax/', 0);
    expect(en).toBe(id);
  });

  it('keeps paths that have no locale segment', () => {
    expect(documentListKey('https://coretaxdjp.pajak.go.id/portal/list', 2)).toBe('portal/list#3');
  });
});
