// PROTOTYPE, throwaway. Keeps the picked directory handle in the extension origin's IndexedDB,
// and writes a base64 PDF into <picked>/<subfolder>/<free name>.
const DB = 'ctd-proto', STORE = 'kv';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function saveDir(h: FileSystemDirectoryHandle) {
  const db = await open();
  await new Promise<void>((res, rej) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(h, 'dir'); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
}
export async function loadDir(): Promise<FileSystemDirectoryHandle | null> {
  const db = await open();
  return new Promise((res, rej) => { const r = db.transaction(STORE).objectStore(STORE).get('dir'); r.onsuccess = () => res(r.result ?? null); r.onerror = () => rej(r.error); });
}

async function freeName(dir: FileSystemDirectoryHandle, name: string) {
  const dot = name.toLowerCase().endsWith('.pdf') ? name.length - 4 : name.length;
  for (let n = 1; n < 1000; n++) {
    const candidate = n === 1 ? name : `${name.slice(0, dot)} (${n})${name.slice(dot)}`;
    try { await dir.getFileHandle(candidate); } catch { return candidate; } // NotFoundError → free
  }
  throw new Error('no free name');
}

export async function writePdf(sub: string, name: string, base64: string) {
  const t0 = performance.now();
  const root = await loadDir();
  if (!root) throw new Error('belum ada folder dipilih (buka popup → Pilih folder)');
  const perm = await (root as any).queryPermission({ mode: 'readwrite' });
  if (perm !== 'granted') throw new Error(`izin folder: ${perm} (buka popup → Izinkan akses folder)`);
  const dir = await root.getDirectoryHandle(sub, { create: true });
  const finalName = await freeName(dir, name);
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const fh = await dir.getFileHandle(finalName, { create: true });
  const w = await (fh as any).createWritable();
  await w.write(bytes);
  await w.close();
  return { ok: true, state: 'written', name: finalName, folder: root.name, ms: Math.round(performance.now() - t0) };
}
