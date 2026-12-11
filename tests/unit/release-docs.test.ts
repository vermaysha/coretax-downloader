// Release documents (spec §12, §13, §14): README, PRIVACY and the manual
// release checklist exist and say what the spec requires.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file: string) => (existsSync(path.resolve(file)) ? readFileSync(path.resolve(file), 'utf8') : '');
const flat = (text: string) => text.replace(/\s+/g, ' ');

const DISCLAIMER =
  'Extension ini tidak dibuat, tidak berafiliasi dengan, dan tidak didukung oleh Direktorat Jenderal Pajak.';

describe('disclaimer (spec §12)', () => {
  it.each(['README.md', 'PRIVACY.md', 'entrypoints/popup/App.svelte'])('appears word for word in %s', (file) => {
    expect(flat(read(file))).toContain(DISCLAIMER);
  });
});

describe('README.md (spec §14)', () => {
  const readme = flat(read('README.md'));

  it('explains installing the release zip with Load unpacked and Developer mode left on', () => {
    expect(readme).toMatch(/GitHub Releases/);
    expect(readme).toMatch(/Load unpacked/);
    expect(readme).toMatch(/Developer mode[^.]*tetap (aktif|menyala)/);
    expect(readme).toContain('chrome://extensions');
  });

  it('says updates are manual', () => {
    expect(readme).toMatch(/[Pp]embaruan[^.]*manual/);
  });

  it('has a note for Brave', () => {
    expect(readme).toMatch(/Brave/);
    expect(readme).toContain('brave://flags');
  });

  it('carries the privacy statement or links it', () => {
    expect(readme).toContain('PRIVACY.md');
  });
});

describe('PRIVACY.md (spec §12)', () => {
  const privacy = flat(read('PRIVACY.md'));

  it('names exactly the permissions the store manifest asks for', () => {
    for (const permission of ['https://coretaxdjp.pajak.go.id/*', '`storage`', '`downloads`', '`offscreen`']) {
      expect(privacy).toContain(permission);
    }
  });

  it('says list totals and parameters stay in page memory only', () => {
    expect(privacy).toMatch(/memori halaman/);
    expect(privacy).toContain('TotalRecords');
  });

  it('says where each stored thing lives and for how long', () => {
    for (const store of ['storage.sync', 'storage.local', 'IndexedDB']) expect(privacy).toContain(store);
    expect(privacy).toMatch(/7 hari/);
  });

  it('rules out tokens, network requests, analytics and servers', () => {
    expect(privacy).toMatch(/token/);
    expect(privacy).toMatch(/cookie/);
    expect(privacy).toMatch(/tidak (membuat|mengirim) permintaan jaringan/);
    expect(privacy).toMatch(/analitik/);
    expect(privacy).toMatch(/server/);
  });

  it('says removing the extension removes its data but keeps saved PDFs', () => {
    expect(privacy).toMatch(/[Mm]enghapus extension/);
    expect(privacy).toMatch(/PDF[^.]*tetap/);
  });
});

describe('docs/release-checklist.md (spec §13, §14)', () => {
  const checklist = flat(read('docs/release-checklist.md'));
  // Every item of spec §13's manual checklist, plus §14's terms check.
  const items: [string, RegExp][] = [
    ['eBupot one-page Batch', /eBupot[^\n]*Halaman ini saja/],
    ['e-Faktur Pajak Keluaran all filtered over ≥ 2 pages', /Pajak Keluaran[^\n]*Semua hasil filter[^\n]*2 halaman/],
    ['e-Faktur Pajak Keluaran current page', /Pajak Keluaran[^\n]*Halaman ini saja/],
    ['Pajak Masukan', /Pajak Masukan/],
    ['per kolom once', /per kolom/],
    ['stop then resume', /Hentikan[^\n]*Lanjutkan/],
    ['session expiry mid-Batch, recorded', /[Ss]esi[^\n]*(berakhir|habis)[^\n]*[Cc]atat/],
    ['Chrome folder pick, grant, restart, still granted', /Chrome[^\n]*folder[^\n]*restart[^\n]*(masih|tetap)/],
    ['Brave fallback and its permission request', /Brave[^\n]*Downloads[^\n]*izin/],
    ['file count equals TotalRecords', /jumlah file[^\n]*TotalRecords/i],
    ['Coretax/DJP terms read before publishing', /ketentuan[^\n]*(Coretax|DJP)/],
    ['own account, downloads only', /akun sendiri/],
    ['zip loads unpacked in Chrome and Brave', /zip[^\n]*Load unpacked[^\n]*Chrome[^\n]*Brave/],
  ];

  it.each(items)('covers: %s', (_name, pattern) => {
    expect(read('docs/release-checklist.md')).toMatch(pattern);
    expect(checklist.length).toBeGreaterThan(0);
  });
});
