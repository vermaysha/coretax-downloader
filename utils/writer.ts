// Where a Batch's Documents go (spec §7). The service worker owns the writer;
// the content script reaches it by messages (a handle never travels).
//
// Two writers: the folder route (`createFolderWriter`, where the browser has
// `showDirectoryPicker`) and the Downloads fallback (`createDownloadsWriter`).
// The window side detects which one applies (`saveRoute.ts`) and names it in
// every message; the service worker picks the writer per message.

import { freeName } from './naming';

/** Whether a Batch may start writing (checked at the start of every Batch). */
export type WriterAccess =
  /** No folder picked yet: "Pilih folder dulu". */
  | { state: 'none' }
  /** Folder picked; permission not (or no longer) granted: "Akses folder diperlukan". */
  | { state: 'prompt' | 'denied'; folder: string }
  | { state: 'granted'; folder: string }
  /** Fallback route: the optional `downloads`/`offscreen` permissions are not granted yet. */
  | { state: 'downloads-permission' }
  /** Fallback route: the one-time "Ask where to save" warning is not confirmed yet. */
  | { state: 'downloads-warning'; folder: string };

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

/** The browser side of the fallback route, a port so the writer can be tested. */
export interface DownloadsPort {
  /** `permissions.contains({permissions: ['downloads', 'offscreen']})`. */
  hasPermission(): Promise<boolean>;
  /** The user confirmed the one-time "Ask where to save" warning. */
  warningConfirmed(): Promise<boolean>;
  /** Parent folder inside Downloads, default "Coretax". */
  parentFolder(): Promise<string>;
  /** The offscreen document turns base64 into a blob URL. */
  mintUrl(base64: string): Promise<string>;
  revokeUrl(url: string): Promise<void>;
  download(options: { url: string; filename: string; conflictAction: 'uniquify'; saveAs: false }): Promise<number>;
  /** Resolves when the download completes or is interrupted; `filename` is the absolute path on disk. */
  waitDone(id: number): Promise<DownloadEnd>;
  /** The last finished download, for the end report's "Buka folder". */
  rememberLast(id: number): Promise<void>;
}

export type DownloadEnd =
  | { state: 'complete'; filename?: string }
  | { state: 'interrupted' | 'timeout'; error?: string };

/** Saves through `chrome.downloads` into `Downloads/<parent>/<Batch subfolder>/` (spec §7 fallback). */
export function createDownloadsWriter(port: DownloadsPort): DocumentWriter {
  async function access(): Promise<WriterAccess> {
    if (!(await port.hasPermission())) return { state: 'downloads-permission' };
    const folder = `Downloads/${await port.parentFolder()}`;
    if (!(await port.warningConfirmed())) return { state: 'downloads-warning', folder };
    return { state: 'granted', folder };
  }

  async function write({ subfolder, name, base64 }: WriteRequest): Promise<WriteResult> {
    try {
      if (!(await port.hasPermission())) return { ok: false, error: 'Izin Downloads diperlukan' };
      const filename = `${await port.parentFolder()}/${subfolder}/${name}`;
      const url = await port.mintUrl(base64);
      try {
        const id = await port.download({ url, filename, conflictAction: 'uniquify', saveAs: false });
        const end = await port.waitDone(id);
        if (end.state !== 'complete') {
          const why = end.state === 'timeout' ? 'waktu habis' : end.error || 'tanpa alasan';
          return { ok: false, error: `Unduhan terputus (${why})` };
        }
        await port.rememberLast(id);
        return { ok: true, name: end.filename ? baseName(end.filename) : name };
      } finally {
        await port.revokeUrl(url).catch(() => {});
      }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  return { access, write };
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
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
