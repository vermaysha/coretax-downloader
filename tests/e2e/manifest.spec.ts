import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The store build (.output/chrome-mv3) must ask for exactly what spec §12 allows.
const CORETAX = 'https://coretaxdjp.pajak.go.id/*';

function readManifest(dir: string) {
  return JSON.parse(readFileSync(path.resolve('.output', dir, 'manifest.json'), 'utf8'));
}

test('store build manifest lists only the permissions in spec §12', () => {
  const m = readManifest('chrome-mv3');
  expect(m.manifest_version).toBe(3);
  expect(m.name).toBe('Unduh PDF Massal untuk Coretax');
  expect(m.minimum_chrome_version).toBe('122');
  expect(m.host_permissions).toEqual([CORETAX]);
  expect(m.permissions).toEqual(['storage']);
  expect([...m.optional_permissions].sort()).toEqual(['downloads', 'offscreen']);
  expect(m.optional_host_permissions).toBeUndefined();
  expect(m.web_accessible_resources).toEqual([
    { resources: ['catcher.js'], matches: [CORETAX] },
  ]);
  expect(m.content_scripts).toEqual([
    expect.objectContaining({ matches: [CORETAX], run_at: 'document_start' }),
  ]);
  expect(m.action?.default_popup).toBe('popup.html');
});

test('e2e build differs only by making the fallback permissions required', () => {
  const m = readManifest('chrome-mv3-e2e');
  expect(m.host_permissions).toEqual([CORETAX]);
  expect([...m.permissions].sort()).toEqual(['downloads', 'offscreen', 'storage']);
  expect(m.optional_permissions).toBeUndefined();
});

test('store build carries no e2e test seams', () => {
  for (const file of ['content-scripts/content.js', 'catcher.js']) {
    const src = readFileSync(path.resolve('.output/chrome-mv3', file), 'utf8');
    expect(src, file).not.toContain('ctdContentScript');
    expect(src, file).not.toContain('ctdCatcher');
  }
});
