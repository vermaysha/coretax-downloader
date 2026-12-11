// The picked folder's handle, kept in the extension origin's IndexedDB (spec §9).
// Used by the folder page (stores it) and the service worker (reads it).

/** The File System Access permission methods Chrome has and TypeScript's DOM lib lacks. */
export interface PermissionedHandle {
  queryPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>;
}

const DB_NAME = 'ctd';
const STORE = 'kv';
const KEY = 'folder';

interface StoredFolder {
  v: 1;
  handle: FileSystemDirectoryHandle;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveFolder(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ v: 1, handle } satisfies StoredFolder, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function loadFolder(): Promise<FileSystemDirectoryHandle | null> {
  const db = await openDb();
  try {
    const stored = await new Promise<StoredFolder | undefined>((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve(request.result as StoredFolder | undefined);
      request.onerror = () => reject(request.error);
    });
    return stored?.handle ?? null;
  } finally {
    db.close();
  }
}
