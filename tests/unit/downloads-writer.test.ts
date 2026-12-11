// Spec §7 fallback route (no folder picker): access goes permission → one-time
// warning → granted, and each write is a chrome.downloads save into
// <parent>/<Batch subfolder>/<name> through an offscreen blob URL. The browser
// side (permissions, storage, offscreen, downloads) is a fake port.
import { describe, it, expect } from 'vitest';
import { createDownloadsWriter, type DownloadsPort } from '@/utils/writer';

function fakePort(overrides: Partial<DownloadsPort> = {}) {
  const log = {
    minted: [] as string[],
    revoked: [] as string[],
    downloads: [] as { url: string; filename: string; conflictAction: string; saveAs: boolean }[],
    remembered: [] as number[],
  };
  const port: DownloadsPort = {
    hasPermission: async () => true,
    warningConfirmed: async () => true,
    parentFolder: async () => 'Coretax',
    mintUrl: async (base64) => {
      log.minted.push(base64);
      return `blob:ext/${log.minted.length}`;
    },
    revokeUrl: async (url) => void log.revoked.push(url),
    download: async (options) => {
      log.downloads.push(options);
      return 40 + log.downloads.length;
    },
    waitDone: async () => ({ state: 'complete', filename: '/home/u/Downloads/Coretax/Sub/a (1).pdf' }),
    rememberLast: async (id) => void log.remembered.push(id),
    ...overrides,
  };
  return { port, log };
}

describe('Downloads writer access', () => {
  it('asks for the downloads permission first', async () => {
    const { port } = fakePort({ hasPermission: async () => false, warningConfirmed: async () => false });
    expect(await createDownloadsWriter(port).access()).toEqual({ state: 'downloads-permission' });
  });

  it('then asks once to turn off "Ask where to save"', async () => {
    const { port } = fakePort({ warningConfirmed: async () => false });
    expect(await createDownloadsWriter(port).access()).toEqual({ state: 'downloads-warning', folder: 'Downloads/Coretax' });
  });

  it('is granted once both are done, under the configured parent', async () => {
    const { port } = fakePort({ parentFolder: async () => 'Pajak' });
    expect(await createDownloadsWriter(port).access()).toEqual({ state: 'granted', folder: 'Downloads/Pajak' });
  });
});

describe('Downloads writer write', () => {
  it('downloads a minted blob URL into <parent>/<subfolder>/<name>, then revokes it', async () => {
    const { port, log } = fakePort();
    const result = await createDownloadsWriter(port).write({ subfolder: 'Sub', name: 'a.pdf', base64: 'JVBERi0=' });

    expect(log.minted).toEqual(['JVBERi0=']);
    expect(log.downloads).toEqual([
      { url: 'blob:ext/1', filename: 'Coretax/Sub/a.pdf', conflictAction: 'uniquify', saveAs: false },
    ]);
    expect(log.revoked).toEqual(['blob:ext/1']);
    expect(log.remembered).toEqual([41]);
    // Chrome's uniquify may rename; the result carries the name on disk.
    expect(result).toEqual({ ok: true, name: 'a (1).pdf' });
  });

  it('keeps the asked name when Chrome reports no path', async () => {
    const { port } = fakePort({ waitDone: async () => ({ state: 'complete' }) });
    expect(await createDownloadsWriter(port).write({ subfolder: 'S', name: 'b.pdf', base64: 'x' })).toEqual({ ok: true, name: 'b.pdf' });
  });

  it('fails an interrupted download and still revokes the URL', async () => {
    const { port, log } = fakePort({ waitDone: async () => ({ state: 'interrupted', error: 'FILE_FAILED' }) });
    const result = await createDownloadsWriter(port).write({ subfolder: 'S', name: 'b.pdf', base64: 'x' });
    expect(result).toEqual({ ok: false, error: 'Unduhan terputus (FILE_FAILED)' });
    expect(log.revoked).toEqual(['blob:ext/1']);
    expect(log.remembered).toEqual([]);
  });

  it('fails without the permission and never downloads', async () => {
    const { port, log } = fakePort({ hasPermission: async () => false });
    const result = await createDownloadsWriter(port).write({ subfolder: 'S', name: 'b.pdf', base64: 'x' });
    expect(result).toEqual({ ok: false, error: 'Izin Downloads diperlukan' });
    expect(log.downloads).toEqual([]);
  });

  it('reports a refused download (e.g. a bad file name) and revokes', async () => {
    const { port, log } = fakePort({
      download: async () => {
        throw new Error('Invalid filename');
      },
    });
    const result = await createDownloadsWriter(port).write({ subfolder: 'S', name: 'b.pdf', base64: 'x' });
    expect(result).toEqual({ ok: false, error: 'Invalid filename' });
    expect(log.revoked).toEqual(['blob:ext/1']);
  });
});
