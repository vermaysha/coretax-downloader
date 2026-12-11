// Spec §11 "Salin info untuk laporan": extension version, page path without
// query, envelope field names (not values) and table column count, nothing else.
import { describe, it, expect } from 'vitest';
import { shapeReportText } from '@/utils/shapeReport';

describe('shapeReportText', () => {
  it('holds the version, path, column count and field names', () => {
    expect(shapeReportText({ path: '/e-invoice-portal/id-ID/output-tax', fields: ['data', 'result'], columns: 9 }, '0.1.0')).toBe(
      [
        'Unduh PDF Massal untuk Coretax 0.1.0',
        'Masalah: respons Coretax tidak dikenali',
        'Halaman: /e-invoice-portal/id-ID/output-tax',
        'Jumlah kolom tabel: 9',
        'Nama field respons: data, result',
      ].join('\n'),
    );
  });

  it('says so when the response had no fields', () => {
    expect(shapeReportText({ path: '/', fields: [], columns: 0 }, '1.0.0')).toContain('Nama field respons: (tidak ada)');
  });
});
