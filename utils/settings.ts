// Settings (spec §9). storage.sync: per-list naming, subfolder format, fallback
// parent folder. storage.local: Batch records (ticket 25), under
// `BATCH_RECORD_PREFIX`. The picked folder handle is in IndexedDB
// (`folderStore.ts`) and is never touched here.
// Every stored value carries `v`; `readVersioned` is the migration hook.

import { cleanFolderName, columnNaming, DEFAULT_SUBFOLDER_FORMAT, originalName, type NamingFn } from './naming';

export type NamingMode = 'asli' | 'kolom';

/** Naming for one Document List (spec §8). */
export interface ListNaming {
  mode: NamingMode;
  /** Header texts, in name order ("kolom" only). */
  columns: string[];
  separator: string;
}

export const DEFAULT_LIST_NAMING: ListNaming = { mode: 'asli', columns: [], separator: '_' };
/** Parent folder in Downloads for the fallback writer (spec §7, §9). */
export const DEFAULT_FALLBACK_PARENT = 'Coretax';
/** Separators the popup offers. */
export const SEPARATORS = ['_', '-', ' ', '.'] as const;

const VERSION = 1;
const NAMING_PREFIX = 'naming:';
const SUBFOLDER_KEY = 'subfolderFormat';
/** storage.sync key of the Downloads fallback's parent folder (read by the Downloads writer). */
export const FALLBACK_PARENT_KEY = 'downloadsParent';
/** storage.local keys of Batch records start with this (ticket 25 writes them). */
export const BATCH_RECORD_PREFIX = 'batch:';

type Versioned<T> = T & { v: number };

/**
 * Migration hook: turns a stored value of any past version into the current
 * shape, or null when it cannot (then the default applies). Add a step per
 * version bump: `if (value.v === 1) value = { ...upgrade(value), v: 2 }`.
 */
function readVersioned<T>(raw: unknown, valid: (value: Versioned<T>) => boolean): T | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Versioned<T>;
  if (value.v !== VERSION || !valid(value)) return null;
  const { v: _v, ...rest } = value;
  return rest as T;
}

async function getSync(key: string): Promise<unknown> {
  return (await browser.storage.sync.get(key))[key];
}

async function setSync<T extends object>(key: string, value: T): Promise<void> {
  await browser.storage.sync.set({ [key]: { v: VERSION, ...value } });
}

const isNaming = (n: Versioned<ListNaming>) =>
  (n.mode === 'asli' || n.mode === 'kolom') &&
  Array.isArray(n.columns) &&
  n.columns.every((c) => typeof c === 'string') &&
  typeof n.separator === 'string';

/** Naming for one Document List key (spec §9), or the default. */
export async function loadListNaming(listKey: string): Promise<ListNaming> {
  return readVersioned<ListNaming>(await getSync(NAMING_PREFIX + listKey), isNaming) ?? { ...DEFAULT_LIST_NAMING, columns: [] };
}

export async function saveListNaming(listKey: string, naming: ListNaming): Promise<void> {
  await setSync(NAMING_PREFIX + listKey, { mode: naming.mode, columns: [...naming.columns], separator: naming.separator });
}

/** The Batch subfolder format, e.g. `{judul halaman} {tanggal} {jam}`. */
export async function loadSubfolderFormat(): Promise<string> {
  const stored = readVersioned<{ format: string }>(await getSync(SUBFOLDER_KEY), (s) => typeof s.format === 'string');
  return stored?.format.trim() || DEFAULT_SUBFOLDER_FORMAT;
}

export async function saveSubfolderFormat(format: string): Promise<void> {
  await setSync(SUBFOLDER_KEY, { format });
}

/**
 * The fallback writer's parent folder under Downloads (spec §7, §9), as a safe
 * folder name; "Coretax" when unset or blank. Read by the Downloads writer.
 */
export async function loadFallbackParent(): Promise<string> {
  const stored = readVersioned<{ name: string }>(await getSync(FALLBACK_PARENT_KEY), (s) => typeof s.name === 'string');
  return stored?.name.trim() ? cleanFolderName(stored.name) : DEFAULT_FALLBACK_PARENT;
}

/** Stores the text as typed; {@link loadFallbackParent} cleans it. */
export async function saveFallbackParent(name: string): Promise<void> {
  await setSync(FALLBACK_PARENT_KEY, { name });
}

/**
 * "Kembalikan semua setelan ke bawaan": clears settings (all of storage.sync)
 * and Batch records. The picked folder and other local flags stay.
 */
export async function resetSettings(): Promise<void> {
  const local = await browser.storage.local.get(null);
  const records = Object.keys(local).filter((key) => key.startsWith(BATCH_RECORD_PREFIX));
  await Promise.all([browser.storage.sync.clear(), records.length ? browser.storage.local.remove(records) : undefined]);
}

/** The naming function a Batch uses for this list's settings. */
export function namingFor(naming: ListNaming): NamingFn {
  return naming.mode === 'kolom' ? columnNaming(naming) : originalName;
}
