// @vitest-environment happy-dom
// Spec §8: cleaning, the 150-character cap, never overwriting, the Batch subfolder,
// and "per kolom" names built from the row's cells.
import { describe, it, expect } from 'vitest';
import {
  batchSubfolder,
  cleanFileName,
  cleanFolderName,
  columnNaming,
  freeName,
  nameFromCells,
  originalName,
  rowTexts,
} from '@/utils/naming';

describe('cleanFileName', () => {
  it('replaces forbidden characters, % and control characters with _', () => {
    expect(cleanFileName('a/b\\c:d*e?f"g<h>i|j%k\u0001l.pdf')).toBe('a_b_c_d_e_f_g_h_i_j_k_l.pdf');
  });

  it('trims leading and trailing spaces and dots', () => {
    expect(cleanFileName('  ..Faktur 01.pdf. ')).toBe('Faktur 01.pdf');
  });

  it('caps the name at 150 characters, keeping .pdf', () => {
    const long = 'x'.repeat(200) + '.pdf';
    const cleaned = cleanFileName(long);
    expect(cleaned).toHaveLength(150);
    expect(cleaned).toBe('x'.repeat(146) + '.pdf');
  });

  it('adds .pdf when the server name has none', () => {
    expect(cleanFileName('Faktur 01')).toBe('Faktur 01.pdf');
    expect(cleanFileName('Faktur 01.PDF')).toBe('Faktur 01.PDF');
  });

  it('falls back to a plain name when nothing is left', () => {
    expect(cleanFileName(' ... ')).toBe('dokumen.pdf');
  });
});

describe('freeName', () => {
  it('keeps the name when it is free', async () => {
    expect(await freeName('a.pdf', async () => false)).toBe('a.pdf');
  });

  it('adds (2), (3)… before .pdf until the name is free', async () => {
    const taken = new Set(['a.pdf', 'a (2).pdf']);
    expect(await freeName('a.pdf', async (n) => taken.has(n))).toBe('a (3).pdf');
  });

  it('keeps a suffixed name within 150 characters', async () => {
    const name = 'x'.repeat(146) + '.pdf';
    const result = await freeName(name, async (n) => n === name);
    expect(result).toBe('x'.repeat(142) + ' (2).pdf');
  });
});

describe('originalName', () => {
  it('uses the server FileName, cleaned', () => {
    expect(originalName({ fileName: 'FK/001.pdf' })).toEqual({ name: 'FK_001.pdf' });
  });

  it('falls back to a plain name without a FileName', () => {
    expect(originalName({ fileName: null })).toEqual({ name: 'dokumen.pdf' });
  });
});

describe('batchSubfolder', () => {
  it('defaults to {judul halaman} {tanggal} {jam}', () => {
    expect(batchSubfolder({ title: 'Pajak Keluaran', at: new Date(2026, 11, 11, 14, 30) })).toBe(
      'Pajak Keluaran 2026-12-11 14.30',
    );
  });

  it('follows a custom format and cleans the result', () => {
    expect(
      batchSubfolder({ title: 'Bukti/Potong', at: new Date(2026, 0, 2, 3, 4), format: '{tanggal}_{judul halaman}' }),
    ).toBe('2026-01-02_Bukti_Potong');
  });

  it('cleans folder names like file names, without adding .pdf', () => {
    expect(cleanFolderName(' .a:b. ')).toBe('a_b');
    expect(cleanFolderName('')).toBe('Batch');
  });
});

describe('nameFromCells ("per kolom")', () => {
  const headers = ['AKSI', 'Nomor Faktur Pajak', 'Nama Pembeli', 'DPP'];
  const cells = ['', '04002600001', 'PT Contoh Makmur', '1000000'];
  const base = { headers, cells, fileName: 'FK_FK-001_1.pdf' };

  it('joins the picked columns, in the picked order, with the separator', () => {
    expect(nameFromCells({ ...base, columns: ['Nama Pembeli', 'Nomor Faktur Pajak'], separator: '_' })).toEqual({
      name: 'PT Contoh Makmur_04002600001.pdf',
    });
    expect(nameFromCells({ ...base, columns: ['Nomor Faktur Pajak', 'DPP'], separator: '-' })).toEqual({
      name: '04002600001-1000000.pdf',
    });
  });

  it('cleans the joined name', () => {
    const slashed = ['', '040/026', 'PT "Contoh"', ''];
    expect(nameFromCells({ ...base, cells: slashed, columns: ['Nomor Faktur Pajak', 'Nama Pembeli'], separator: ' ' })).toEqual({
      name: '040_026 PT _Contoh_.pdf',
    });
  });

  it('falls back to FileName when a picked column is empty, and says why', () => {
    const empty = ['', '04002600001', '  ', '1'];
    expect(nameFromCells({ ...base, cells: empty, columns: ['Nomor Faktur Pajak', 'Nama Pembeli'], separator: '_' })).toEqual({
      name: 'FK_FK-001_1.pdf',
      fallback: 'kolom "Nama Pembeli" kosong',
    });
  });

  it('falls back to FileName when a picked header is no longer on the list', () => {
    expect(nameFromCells({ ...base, columns: ['Nomor Faktur Pajak', 'NPWP Pembeli'], separator: '_' })).toEqual({
      name: 'FK_FK-001_1.pdf',
      fallback: 'kolom "NPWP Pembeli" tidak ada lagi',
    });
  });

  it('falls back to FileName when the row lacks the cell', () => {
    expect(nameFromCells({ ...base, cells: ['', '1'], columns: ['DPP'], separator: '_' })).toEqual({
      name: 'FK_FK-001_1.pdf',
      fallback: 'kolom "DPP" kosong',
    });
  });

  it('uses FileName when no column is picked', () => {
    expect(nameFromCells({ ...base, columns: [], separator: '_' })).toEqual({
      name: 'FK_FK-001_1.pdf',
      fallback: 'tidak ada kolom dipilih',
    });
  });

  it('matches headers ignoring extra spaces', () => {
    expect(nameFromCells({ ...base, headers: ['AKSI', ' Nomor  Faktur Pajak '], columns: ['Nomor Faktur Pajak'], separator: '_' }).name).toBe(
      '04002600001.pdf',
    );
  });
});

describe('columnNaming', () => {
  function row(): HTMLTableRowElement {
    document.body.innerHTML = `<table>
      <thead><tr><th><input type="checkbox"></th><th>AKSI</th><th>Nomor Faktur Pajak</th><th>Nama Pembeli</th></tr>
             <tr><th></th><th><input></th><th><input></th><th><input></th></tr></thead>
      <tbody><tr><td><input type="checkbox"></td><td><button>PDF</button></td><td> 04002600001 </td><td>PT Contoh Makmur</td></tr></tbody>
    </table>`;
    return document.querySelector('tbody tr')!;
  }

  it('reads the cells of the clicked row under the first header row', () => {
    const naming = columnNaming({ columns: ['Nomor Faktur Pajak', 'Nama Pembeli'], separator: '_' });
    expect(naming({ fileName: 'FK.pdf', row: row() })).toEqual({ name: '04002600001_PT Contoh Makmur.pdf' });
  });

  it('falls back to FileName without a row', () => {
    const naming = columnNaming({ columns: ['Nama Pembeli'], separator: '_' });
    expect(naming({ fileName: 'FK.pdf' })).toEqual({ name: 'FK.pdf', fallback: 'baris tidak terbaca' });
  });
});

describe('rowTexts', () => {
  function table(body: string): HTMLTableElement {
    const t = document.createElement('table');
    t.innerHTML = `<thead><tr><th>Nomor Pemotongan</th><th>Status</th></tr></thead><tbody>${body}</tbody>`;
    return t;
  }
  const firstRow = (t: HTMLTableElement) => t.querySelector('tbody tr') as HTMLTableRowElement;

  it('leaves out the responsive column label PrimeNG puts in each cell', () => {
    const t = table(
      '<tr><td><span class="p-column-title">Nomor Pemotongan</span>2608X06RL</td><td><span class="p-column-title">Status</span>NORMAL</td></tr>',
    );
    expect(rowTexts(firstRow(t))).toEqual(['2608X06RL', 'NORMAL']);
  });

  it('leaves out a cell label equal to its header, whatever its markup', () => {
    const t = table('<tr><td><span class="label">Nomor Pemotongan</span><span>2608X06RL</span></td><td>NORMAL</td></tr>');
    expect(rowTexts(firstRow(t))).toEqual(['2608X06RL', 'NORMAL']);
  });

  it('keeps a value that merely contains the header text later on', () => {
    const t = table('<tr><td>2608X06RL</td><td>Status NORMAL</td></tr>');
    expect(rowTexts(firstRow(t))).toEqual(['2608X06RL', 'Status NORMAL']);
  });
});
