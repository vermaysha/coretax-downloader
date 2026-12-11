// Where a Batch's Documents go (spec §7). The service worker owns the writer;
// the content script reaches it by messages (a handle never travels).
//
// Folder route: this file. Ticket 23 adds the Downloads fallback as a second
// `DocumentWriter` and the service worker picks one per Batch.

import { freeName } from './naming';

/** Whether a Batch may start writing (checked at the start of every Batch). */
export type WriterAccess =
  /** No folder picked yet: "Pilih folder dulu". */
  | { state: 'none' }
  /** Folder picked; permission not (or no longer) granted: "Akses folder diperlukan". */
  | { state: 'prompt' | 'denied'; folder: string }
  | { state: 'granted'; folder: string };

export interface WriteRequest {
  /** The Batch subfolder (one path segment, already cleaned). */
  subfolder: string;
  /** Cleaned file name; the writer makes it free. */
  name: string;
  /** PDF bytes as base64. */
  base64: string;
}

export type WriteResult = { ok: true; name: string } | { ok: false; error: string };

export interface DocumentWriter {
  access(): Promise<WriterAccess>;
  write(request: WriteRequest): Promise<WriteResult>;
}

/** The File System Access permission methods Chrome has and TS's DOM lib lacks. */
interface PermissionedHandle {
  queryPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>;
}

/** Writes into the folder the user picked; `getRoot` loads its handle (IndexedDB). */
export function createFolderWriter(getRoot: () => Promise<FileSystemDirectoryHandle | null>): DocumentWriter {
  async function access(): Promise<WriterAccess> {
    const root = await getRoot();
    if (!root) return { state: 'none' };
    const state = await (root as unknown as PermissionedHandle).queryPermission({ mode: 'readwrite' });
    return { state, folder: root.name };
  }

  async function write({ subfolder, name, base64 }: WriteRequest): Promise<WriteResult> {
    try {
      const root = await getRoot();
      if (!root) return { ok: false, error: 'Belum ada folder yang dipilih' };
      const state = await (root as unknown as PermissionedHandle).queryPermission({ mode: 'readwrite' });
      if (state !== 'granted') return { ok: false, error: 'Akses folder diperlukan' };

      const dir = await root.getDirectoryHandle(subfolder, { create: true });
      const finalName = await freeName(name, (candidate) => fileExists(dir, candidate));
      const file = await dir.getFileHandle(finalName, { create: true });
      const writable = await file.createWritable();
      await writable.write(base64ToBytes(base64));
      await writable.close();
      return { ok: true, name: finalName };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  return { access, write };
}

async function fileExists(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return false;
    // A directory of that name (TypeMismatchError) also makes the name taken.
    return true;
  }
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
