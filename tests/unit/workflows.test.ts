// GitHub Actions workflows (spec §13 CI, §14 release). Read as text: the
// checks are about which actions run and what a tag push does.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const dir = path.resolve('.github/workflows');
const workflows = Object.fromEntries(
  readdirSync(dir)
    .filter((f) => f.endsWith('.yml'))
    .map((f) => [f, readFileSync(path.join(dir, f), 'utf8')]),
);

// First major of each action whose action.yml says `using: node24`
// (checked on each action's tags; earlier majors use the deprecated Node 20).
const FIRST_NODE24_MAJOR: Record<string, number> = {
  'actions/checkout': 5,
  'actions/setup-node': 5,
  'actions/upload-artifact': 6,
};

describe('workflows', () => {
  it('use only actions whose major runs on Node 24', () => {
    const uses = Object.entries(workflows).flatMap(([file, text]) =>
      [...text.matchAll(/uses:\s*([\w.-]+\/[\w.-]+)@v(\d+)/g)].map((m) => ({ file, action: m[1] ?? '', major: Number(m[2]) })),
    );
    expect(uses.length).toBeGreaterThan(0);
    for (const { file, action, major } of uses) {
      const first = FIRST_NODE24_MAJOR[action];
      expect(first, `${file}: ${action} is not a known Node 24 action`).toBeDefined();
      expect(major, `${file}: ${action}@v${major}`).toBeGreaterThanOrEqual(first ?? Infinity);
    }
  });

  describe('release', () => {
    const release = workflows['release.yml'] ?? '';

    it('runs on a version tag push only', () => {
      expect(release).toMatch(/on:\s*\n\s+push:\s*\n\s+tags:\s*\n\s+- ['"]?v\*/);
      expect(release).not.toMatch(/pull_request/);
    });

    it('refuses a tag that does not match package.json', () => {
      expect(release).toContain('npm pkg get version');
      expect(release).toContain('GITHUB_REF_NAME');
    });

    it('runs every CI check before building the zip', () => {
      const order = ['npm ci', 'npm run typecheck', 'npm test', 'npm run e2e'].map((step) => release.indexOf(step));
      expect(order.every((i) => i >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    });

    it('attaches the zip to a draft Release, leaving publishing to the maintainer', () => {
      expect(release).toMatch(/gh release create[^\n]*\\\n\s*--draft/);
      expect(release).toMatch(/\.output\/\S*-chrome\.zip/);
      expect(release).toMatch(/permissions:\s*\n\s+contents: write/);
    });
  });
});
