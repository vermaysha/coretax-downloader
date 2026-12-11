import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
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
