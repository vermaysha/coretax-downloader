import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

// Prototypes under .scratch/ are throwaway (ticket 18): shipped code and tests never import them.
const ROOT = path.resolve(__dirname, '../..');
const SKIP = new Set(['node_modules', '.output', '.wxt', '.scratch', '.git', '.implement-notes', 'test-results', 'playwright-report', '.claude']);
const CODE = /\.(ts|js|mjs|cjs|svelte|html)$/;

function codeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return codeFiles(full);
    return CODE.test(name) ? [full] : [];
  });
}

describe('repository', () => {
  it('has code files to check', () => {
    expect(codeFiles(ROOT).length).toBeGreaterThan(5);
  });

  it('imports nothing from the .scratch prototypes', () => {
    const offenders = codeFiles(ROOT).filter((f) =>
      /(from\s+|import\s*\(\s*|src=)['"][^'"]*\.scratch\//.test(readFileSync(f, 'utf8')),
    );
    expect(offenders.map((f) => path.relative(ROOT, f))).toEqual([]);
  });
});
