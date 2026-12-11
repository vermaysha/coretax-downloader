// Spec §5, §12: the catcher keeps only the filter, sort and paging of a list
// request, to notice a list that changes under a Batch.
import { describe, it, expect } from 'vitest';
import { listQuery } from '@/utils/listQuery';

const body = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    First: 50,
    Rows: 50,
    SortField: null,
    SortOrder: 1,
    Filters: [],
    LanguageId: 'id-ID',
    TaxpayerAggregateIdentifier: 'TP-FIKTIF-0001',
    ...over,
  });

describe('listQuery', () => {
  it('keeps First apart from filter, sort and page size', () => {
    const a = listQuery(body());
    const b = listQuery(body({ First: 100 }));
    expect(a.first).toBe(50);
    expect(b.first).toBe(100);
    expect(a.query).toBe(b.query);
  });

  it('changes with the filter, the sort or the page size', () => {
    const base = listQuery(body()).query;
    expect(listQuery(body({ Filters: [{ PropertyName: 'Nama', Value: 'PT' }] })).query).not.toBe(base);
    expect(listQuery(body({ SortField: 'Nama' })).query).not.toBe(base);
    expect(listQuery(body({ SortOrder: -1 })).query).not.toBe(base);
    expect(listQuery(body({ Rows: 10 })).query).not.toBe(base);
  });

  it('changes with eBupot\'s tax period, tax year and withholding type, kept outside Filters', () => {
    const ebupot = (over: Record<string, unknown> = {}) => body({ WithholdingType: 'BPPU', TaxPeriod: 11, TaxYear: 2026, ...over });
    const base = listQuery(ebupot()).query;
    expect(listQuery(ebupot({ TaxPeriod: 10 })).query).not.toBe(base);
    expect(listQuery(ebupot({ TaxYear: 2025 })).query).not.toBe(base);
    expect(listQuery(ebupot({ WithholdingType: 'BPNR' })).query).not.toBe(base);
    expect(listQuery(ebupot({ First: 10 })).query).toBe(base);
  });

  it('never keeps the taxpayer identifier or other fields', () => {
    expect(listQuery(body()).query).not.toContain('TP-FIKTIF');
    expect(listQuery(body()).query).not.toContain('id-ID');
  });

  it('is unknown for a body it cannot read', () => {
    expect(listQuery(undefined)).toEqual({ query: null, first: null });
    expect(listQuery('not json')).toEqual({ query: null, first: null });
    expect(listQuery(JSON.stringify({ LanguageId: 'id-ID' }))).toEqual({ query: null, first: null });
  });
});
