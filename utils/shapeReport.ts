// "Salin info untuk laporan" (spec §11): what a user can paste into a GitHub
// issue when Coretax answers in a shape the extension does not know. Names and
// counts only; never a value from the response or the page.

import type { ShapeReport } from './batchState';

export function shapeReportText(report: ShapeReport, version: string): string {
  return [
    `Unduh PDF Massal untuk Coretax ${version}`,
    'Masalah: respons Coretax tidak dikenali',
    `Halaman: ${report.path}`,
    `Jumlah kolom tabel: ${report.columns}`,
    `Nama field respons: ${report.fields.length ? report.fields.join(', ') : '(tidak ada)'}`,
  ].join('\n');
}
