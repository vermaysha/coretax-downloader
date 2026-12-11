import { test, expect, chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// `npm run zip` makes the file the release workflow attaches (spec §14): it must
// load with "Load unpacked" once extracted, so manifest.json sits at its root,
// and it is the store build, not the e2e build.
const pkg = JSON.parse(readFileSync(path.resolve('package.json'), 'utf8'));
const zip = path.resolve('.output', `${pkg.name}-${pkg.version}-chrome.zip`);

const list = () => execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).split('\n').filter(Boolean);
const read = (entry: string) => execFileSync('unzip', ['-p', zip, entry], { encoding: 'utf8' });

test('release zip is named after the package version', () => {
  expect(existsSync(zip), zip).toBe(true);
});

test('release zip holds the store build with manifest.json at its root', () => {
  const entries = list();
  for (const file of ['manifest.json', 'catcher.js', 'background.js', 'popup.html', 'content-scripts/content.js', 'icon/128.png']) {
    expect(entries, file).toContain(file);
  }
  const manifest = JSON.parse(read('manifest.json'));
  expect(manifest.version).toBe(pkg.version);
  expect(manifest.permissions).toEqual(['storage']);
  expect(read('catcher.js')).not.toContain('ctdCatcher');
});

test('extracted release zip loads unpacked and its popup opens', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ctd-zip-'));
  const extensionDir = path.join(root, 'extension');
  execFileSync('unzip', ['-q', zip, '-d', extensionDir]);
  const context = await chromium.launchPersistentContext(path.join(root, 'profile'), {
    channel: 'chromium',
    args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
  });
  try {
    const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const id = new URL(sw.url()).host;
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${id}/popup.html`);
    await expect(popup.getByText('tidak berafiliasi dengan')).toBeVisible();
  } finally {
    await context.close();
    rmSync(root, { recursive: true, force: true });
  }
});
