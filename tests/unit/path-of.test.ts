// The path of an address or request URL, without query and hash: the list
// source key and the "Salin info untuk laporan" path. Never throws.
import { describe, expect, it } from 'vitest';
import { pathOf } from '@/utils/url';

describe('pathOf', () => {
  it('strips the origin, query and hash of an absolute URL', () => {
    expect(pathOf('https://coretaxdjp.pajak.go.id/e-invoice-portal/id-ID/output-tax?x=1#top')).toBe('/e-invoice-portal/id-ID/output-tax');
  });

  it('strips query and hash of something that is not an absolute URL, without throwing', () => {
    expect(pathOf('/api/list?x=1#y')).toBe('/api/list');
    expect(pathOf('')).toBe('');
  });
});
