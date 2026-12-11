// Spec §7 folder route: access check at Batch start and writing into
// <picked>/<Batch subfolder>/<free name>. The directory handle is an in-memory
// fake of the File System Access API (a platform boundary).
import { describe, it, expect } from 'vitest';
import { createFolderWriter } from '@/utils/writer';

type Permission = 'granted' | 'prompt' | 'denied';

class FakeDir {
  dirs = new Map<string, FakeDir>();
  files = new Map<string, Uint8Array>();
  constructor(
    public name: string,
    public permission: Permission = 'granted',
  ) {}
  async queryPermission() {
    return this.permission;
  }
  async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
    let dir = this.dirs.get(name);
    if (!dir && opts?.create) this.dirs.set(name, (dir = new FakeDir(name)));
    if (!dir) throw new DOMException('missing', 'NotFoundError');
    return dir;
  }
  async getFileHandle(name: string, opts?: { create?: boolean }) {
    if (!this.files.has(name) && !opts?.create) throw new DOMException('missing', 'NotFoundError');
    return {
      createWritable: async () => {
        const chunks: Uint8Array[] = [];
        return {
          write: async (data: Uint8Array) => void chunks.push(data),
          // A file appears only when complete.
          close: async () => void this.files.set(name, chunks[0] ?? new Uint8Array()),
        };
      },
    };
  }
}

const asHandle = (dir: FakeDir) => dir as unknown as FileSystemDirectoryHandle;
const PDF_B64 = btoa('%PDF-1.4 fiktif');

describe('folder writer', () => {
  it('reports "none" when no folder was picked', async () => {
    const writer = createFolderWriter(async () => null);
    expect(await writer.access()).toEqual({ state: 'none' });
  });

  it('reports the folder name and its permission', async () => {
    expect(await createFolderWriter(async () => asHandle(new FakeDir('Coretax', 'prompt'))).access()).toEqual({
      state: 'prompt',
      folder: 'Coretax',
    });
    expect(await createFolderWriter(async () => asHandle(new FakeDir('Coretax'))).access()).toEqual({
      state: 'granted',
      folder: 'Coretax',
    });
  });

  it('writes the PDF bytes into the Batch subfolder', async () => {
    const root = new FakeDir('Coretax');
    const writer = createFolderWriter(async () => asHandle(root));

    const result = await writer.write({ subfolder: 'Pajak Keluaran 2026-12-11 14.30', name: 'FK_1.pdf', base64: PDF_B64 });

    expect(result).toEqual({ ok: true, name: 'FK_1.pdf' });
    const file = root.dirs.get('Pajak Keluaran 2026-12-11 14.30')!.files.get('FK_1.pdf')!;
    expect(new TextDecoder().decode(file)).toBe('%PDF-1.4 fiktif');
  });

  it('never overwrites: a taken name gets (2)', async () => {
    const root = new FakeDir('Coretax');
    const writer = createFolderWriter(async () => asHandle(root));
    await writer.write({ subfolder: 'S', name: 'a.pdf', base64: PDF_B64 });

    expect(await writer.write({ subfolder: 'S', name: 'a.pdf', base64: PDF_B64 })).toEqual({ ok: true, name: 'a (2).pdf' });
    expect([...root.dirs.get('S')!.files.keys()]).toEqual(['a.pdf', 'a (2).pdf']);
  });

  it('refuses to write without access', async () => {
    const writer = createFolderWriter(async () => asHandle(new FakeDir('Coretax', 'prompt')));
    expect(await writer.write({ subfolder: 'S', name: 'a.pdf', base64: PDF_B64 })).toMatchObject({ ok: false });
  });
});
