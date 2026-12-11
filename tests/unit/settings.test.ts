// Spec §9: settings live in storage.sync, Batch records in storage.local, every
// value carries `v: 1`, and reset clears both. browser.storage is WXT's
// in-memory fake (a platform boundary).
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  DEFAULT_FALLBACK_PARENT,
  DEFAULT_LIST_NAMING,
  loadFallbackParent,
  loadListNaming,
  loadSubfolderFormat,
  namingFor,
  resetSettings,
  saveFallbackParent,
  saveListNaming,
  saveSubfolderFormat,
} from '@/utils/settings';
import { DEFAULT_SUBFOLDER_FORMAT, originalName } from '@/utils/naming';

const KEY = 'e-invoice-portal/output-tax#1';

beforeEach(() => fakeBrowser.reset());

describe('defaults', () => {
  it('are "asli", "_", the default subfolder format and "Coretax"', async () => {
    expect(await loadListNaming(KEY)).toEqual({ mode: 'asli', columns: [], separator: '_' });
    expect(DEFAULT_LIST_NAMING).toEqual({ mode: 'asli', columns: [], separator: '_' });
    expect(await loadSubfolderFormat()).toBe(DEFAULT_SUBFOLDER_FORMAT);
    expect(await loadFallbackParent()).toBe('Coretax');
    expect(DEFAULT_FALLBACK_PARENT).toBe('Coretax');
  });
});

describe('per-list naming', () => {
  it('is kept per Document List key, in storage.sync, with v: 1', async () => {
    const naming = { mode: 'kolom' as const, columns: ['Nama Pembeli', 'Nomor Faktur Pajak'], separator: '-' };
    await saveListNaming(KEY, naming);

    expect(await loadListNaming(KEY)).toEqual(naming);
    expect(await loadListNaming('e-invoice-portal/output-tax#2')).toEqual(DEFAULT_LIST_NAMING);
    const raw = Object.values(await browser.storage.sync.get(null));
    expect(raw).toEqual([{ v: 1, ...naming }]);
  });

  it('falls back to the default for a value it cannot read (migration hook)', async () => {
    await saveListNaming(KEY, { mode: 'kolom', columns: ['A'], separator: '_' });
    const [storageKey] = Object.keys(await browser.storage.sync.get(null));
    await browser.storage.sync.set({ [storageKey!]: { v: 99, mode: 'kolom' } });
    expect(await loadListNaming(KEY)).toEqual(DEFAULT_LIST_NAMING);
    await browser.storage.sync.set({ [storageKey!]: { v: 1, mode: 'weird', columns: 'x' } });
    expect(await loadListNaming(KEY)).toEqual(DEFAULT_LIST_NAMING);
  });
});

describe('subfolder format and fallback parent folder', () => {
  it('survive as saved, each with v: 1', async () => {
    await saveSubfolderFormat('{tanggal} {judul halaman}');
    await saveFallbackParent('Pajak');
    expect(await loadSubfolderFormat()).toBe('{tanggal} {judul halaman}');
    expect(await loadFallbackParent()).toBe('Pajak');
    for (const value of Object.values(await browser.storage.sync.get(null))) expect(value).toMatchObject({ v: 1 });
  });

  it('use the default when left blank', async () => {
    await saveSubfolderFormat('   ');
    await saveFallbackParent('');
    expect(await loadSubfolderFormat()).toBe(DEFAULT_SUBFOLDER_FORMAT);
    expect(await loadFallbackParent()).toBe('Coretax');
  });

  it('give a fallback parent that is a safe folder name', async () => {
    await saveFallbackParent(' Pajak/2026: ');
    expect(await loadFallbackParent()).toBe('Pajak_2026_');
  });
});

describe('resetSettings', () => {
  it('clears settings and Batch records, and keeps other local flags', async () => {
    await saveListNaming(KEY, { mode: 'kolom', columns: ['A'], separator: '_' });
    await saveSubfolderFormat('{jam}');
    await saveFallbackParent('Lain');
    await browser.storage.local.set({ [`batch:${KEY}`]: { v: 1 }, fallbackWarningConfirmed: true });

    await resetSettings();

    expect(await browser.storage.sync.get(null)).toEqual({});
    expect(await browser.storage.local.get(null)).toEqual({ fallbackWarningConfirmed: true });
    expect(await loadListNaming(KEY)).toEqual(DEFAULT_LIST_NAMING);
  });
});

describe('namingFor', () => {
  it('is the original name in "asli" and the column name in "kolom"', () => {
    expect(namingFor({ mode: 'asli', columns: ['A'], separator: '_' })).toBe(originalName);
    const byColumns = namingFor({ mode: 'kolom', columns: ['A'], separator: '_' });
    expect(byColumns({ fileName: 'x.pdf' })).toMatchObject({ name: 'x.pdf', fallback: 'baris tidak terbaca' });
  });
});
