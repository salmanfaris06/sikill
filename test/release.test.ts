import { expect, test } from 'bun:test';
import { applicationFiles, authorize, changelog, distributionPatch, downloads, nextVersion, releasePull } from '../scripts/release';

const previous = { version: '0.3.3', dependencies: { react: '19.3.0' } };

test('documentation, tests, CI and version metadata do not start a native release', () => {
  const paths = ['README.md', 'docs/example.md', 'test/scan.test.ts', 'scripts/npm-readme.ts',
    'scripts/npm-smoke.ts', '.github/workflows/native.yml', 'CHANGELOG.md', 'package.json'];
  expect(applicationFiles(paths, previous, { ...previous, version: '0.3.4' })).toEqual([]);
});

test('include code, package inputs and changed runtime dependencies in the release history', () => {
  const current = { ...previous, dependencies: { react: '19.3.1' } };
  expect(applicationFiles(['README.md', 'src/scan.ts', 'test/scan.test.ts', 'scripts/npm-launcher.ts', 'package.json'], previous, current))
    .toEqual(['src/scan.ts', 'scripts/npm-launcher.ts', 'package.json']);
  expect(applicationFiles(['bun.lock'], previous, previous)).toEqual(['bun.lock']);
  expect(applicationFiles(['package.json'], previous, { version: '0.3.3' })).toEqual(['package.json']);
});

test('choose a numerical patch above both the checkout and the README launcher', () => {
  expect(nextVersion('0.3.3', '0.3.5', ['fix: preserve history'])).toBe('0.3.6');
  expect(nextVersion('0.3.10', '0.3.9', ['chore(deps): update renderer'])).toBe('0.3.11');
  expect(nextVersion('0.4.0', '0.3.99', ['refactor: simplify imports'])).toBe('0.4.1');
  expect(() => nextVersion('0.3.3', '0.3.5-rc.1', ['fix: repair launcher'])).toThrow('stable');
});

test('the highest impact wins for squash, scoped, and merge commit subjects', () => {
  const feature = 'Merge pull request #12 from team/metrics\n\nfeat(report): show new metric';
  expect(nextVersion('0.3.3', '0.3.5', ['fix: prevent duplicates', feature])).toBe('0.4.0');
  expect(nextVersion('0.3.3', '0.3.5', ['feat: expand export', 'feat!: change format'])).toBe('1.0.0');
  expect(nextVersion('1.2.3', '1.2.5', ['fix(api)!: remove old fields'])).toBe('2.0.0');
  expect(nextVersion('1.2.3', '1.2.5', ['feat: export\n\nBREAKING CHANGE: renamed columns'])).toBe('2.0.0');
});

const release = {
  user: { type: 'Bot', id: 42 }, base: { ref: 'main', sha: 'base' },
  head: { ref: 'automation/release', sha: 'generated', repo: { full_name: 'salmanfaris06/sikill' } },
  merged_at: '2026-01-01', merge_commit_sha: 'abc'
};

test('auto-merge requires the release app proposal and the exact generated head and base', () => {
  const pr = { ...release, state: 'open', draft: false, merged_at: null, merge_commit_sha: null };
  authorize(pr, 'base', 'generated', '42');
  expect(() => authorize(pr, 'base', 'replacement', '42')).toThrow('changed');
  expect(() => authorize(pr, 'newer', 'generated', '42')).toThrow('changed');
  for (const change of [{ state: 'closed' }, { draft: true }, { user: { type: 'User', id: 42 } },
  { user: { type: 'Bot', id: 43 } }, { head: { ...pr.head, repo: null } }]) {
    expect(() => authorize({ ...pr, ...change }, 'base', 'generated', '42')).toThrow('release app');
  }
});

test('only the merged release app PR in this repository authorizes the exact release SHA', () => {
  expect(releasePull([release], 'abc', '42')).toBe(true);
  expect(releasePull([release], 'abc', '')).toBe(false);
  expect(releasePull([release], 'abc', '43')).toBe(false);
  expect(releasePull([release], 'def', '42')).toBe(false);
  for (const change of [{ merged_at: null }, { head: { ...release.head, ref: 'feature' } },
  { head: { ...release.head, repo: { full_name: 'fork/sikill' } } }, { base: { ...release.base, ref: 'preview' } }]) {
    expect(releasePull([{ ...release, ...change }], 'abc', '42')).toBe(false);
  }
});

test('promote migration notes once and retain old releases, or derive notes from the application commits', () => {
  const history = '## 0.3.3\n\n- Prior release.\n';
  const heading = '# Changelog\n\n';
  const entry = '## [0.4.0](https://github.com/salmanfaris06/sikill/releases/tag/v0.4.0) · 2026-01-02\n\n';
  const messages = ['Merge pull request #12 from team/metrics\n\nfeat: add report'];
  expect(changelog(heading + '## Unreleased\n\n- Rescan required.\n\n' + history, '0.4.0', '2026-01-02', messages))
    .toBe(heading + entry + '- Rescan required.\n\n' + history);
  expect(changelog(heading + history, '0.4.0', '2026-01-02', messages))
    .toBe(heading + entry + '- feat: add report\n\n' + history);
});

test('a distribution request is explicit, pinned to the next patch and consumed once', () => {
  const header = '# Changelog\n\n';
  const request = header + '## Unreleased (distribution patch 0.3.6)\n\n';
  const log = request + '- Align downloads.\n\n## 0.3.3\n\n- Previous.\n';
  expect(distributionPatch(header + '## Unreleased\n\n- New notes.\n')).toBeUndefined();
  expect(distributionPatch(log)).toBe('0.3.6');
  const version = nextVersion('0.3.3', '0.3.5', []);
  const released = changelog(log, version, '2026-01-02', []);
  expect(released).toContain('releases/tag/v0.3.6) · 2026-01-02\n\n- Align downloads.\n\n## 0.3.3');
  expect(distributionPatch(released)).toBeUndefined();
  expect(() => changelog(log, '0.3.7', '2026-01-02', [])).toThrow('next patch');
  expect(() => changelog(log, version, '2026-01-02', ['fix: new behavior'])).toThrow('application changes');
  expect(() => changelog(request, version, '2026-01-02', [])).toThrow('release notes');
});

test('update all eight downloads and checksums without rewriting migration references', () => {
  const links = Array.from({ length: 8 }, (_, i) => `/releases/download/v0.3.2/file-${i}`).join('\n');
  const readme = `### Native downloads\nSee /releases/tag/v0.3.2\n${links}\n### Upgrade\nFrom v0.3.2`;
  const updated = downloads(readme, '0.4.0');
  expect(updated).toContain('/releases/tag/v0.4.0');
  expect(updated).toContain(links.replaceAll('v0.3.2', 'v0.4.0'));
  expect(updated).toEndWith('From v0.3.2');
  expect(() => downloads(readme.replace(links, ''), '0.4.0')).toThrow('eight');
});
