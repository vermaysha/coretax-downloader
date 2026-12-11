// Spec §8: cleaning, the 150-character cap, never overwriting, and the Batch subfolder.
import { describe, it, expect } from 'vitest';
import { batchSubfolder, cleanFileName, cleanFolderName, freeName, originalName } from '@/utils/naming';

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
    expect(originalName({ fileName: 'FK/001.pdf' })).toBe('FK_001.pdf');
  });

  it('falls back to a plain name without a FileName', () => {
    expect(originalName({ fileName: null })).toBe('dokumen.pdf');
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
