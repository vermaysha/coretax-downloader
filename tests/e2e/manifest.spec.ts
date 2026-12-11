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

test('store build carries its own icon at every size Chrome asks for', () => {
  const m = readManifest('chrome-mv3');
  const sizes = ['16', '32', '48', '128'];
  expect(Object.keys(m.icons ?? {}).sort()).toEqual([...sizes].sort());
  for (const size of sizes) {
    const png = readFileSync(path.resolve('.output/chrome-mv3', m.icons[size].replace(/^\//, '')));
    // PNG signature, then IHDR width/height (big-endian) equal to the declared size.
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(Number(size));
    expect(png.readUInt32BE(20)).toBe(Number(size));
  }
});

test('store build carries the package version, so the zip name matches the tag', () => {
  const pkg = JSON.parse(readFileSync(path.resolve('package.json'), 'utf8'));
  expect(readManifest('chrome-mv3').version).toBe(pkg.version);
  expect(pkg.version).toMatch(/^0\.\d+\.\d+$/); // v0.x: GitHub Releases only (spec §14)
});

test('store build is unminified (spec §14)', () => {
  const src = readFileSync(path.resolve('.output/chrome-mv3/catcher.js'), 'utf8');
  expect(src).toContain('function readBody(');
  expect(src.split('\n').length).toBeGreaterThan(50);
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
