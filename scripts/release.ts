import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

const repo = 'salmanfaris06/sikill';
const appFiles = ['bun.lock', 'scripts/build.ts', 'scripts/notices.ts', 'scripts/npm.ts', 'scripts/npm-launcher.ts'];
const releaseFiles = ['CHANGELOG.md', 'README.md', 'package.json'];

type Manifest = { version: string; dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> };
type Pull = {
  user: { type: string; id: number };
  merged_at: string | null; merge_commit_sha: string | null;
  base: { ref: string; sha: string };
  head: { ref: string; sha: string; repo: { full_name: string } | null };
};

function trustedPull(pr: Pull, bot: string) {
  return pr.user.type === 'Bot' && String(pr.user.id) === bot && pr.base.ref === 'main' &&
    pr.head.ref === 'automation/release' && pr.head.repo?.full_name === repo;
}

export function releasePull(pulls: Pull[], sha: string, bot: string) {
  return pulls.some(pr => pr.merged_at && pr.merge_commit_sha === sha && trustedPull(pr, bot));
}

export function authorize(pr: Pull & { state: string; draft: boolean }, base: string, head: string, bot: string) {
  assert(trustedPull(pr, bot) && pr.state === 'open' && !pr.draft, 'Expected an open release app PR');
  assert(pr.base.sha === base && pr.head.sha === head, 'Release PR changed during preparation');
}

export function applicationFiles(files: string[], previous: Manifest, current: Manifest) {
  return files.filter(file => file.startsWith('src/') || appFiles.includes(file) ||
    (file === 'package.json' && (!isDeepStrictEqual(previous.dependencies, current.dependencies) ||
      !isDeepStrictEqual(previous.optionalDependencies, current.optionalDependencies))));
}

function stable(version: string) {
  assert(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version), `Expected a stable version: ${version}`);
  return version.split('.').map(Number);
}

function subject(message: string) {
  const lines = message.trim().split(/\r?\n/);
  return /^Merge pull request #/.test(lines[0]) ? lines.slice(1).find(line => line.trim()) ?? lines[0] : lines[0];
}

export function nextVersion(source: string, latest: string, messages: string[]) {
  const a = stable(source), b = stable(latest);
  const [major, minor, patch] = (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0 ? a : b;
  if (messages.some(msg => /^\w+(?:\([^)]+\))?!:/.test(subject(msg)) || /^BREAKING[ -]CHANGE:/m.test(msg))) {
    return `${major + 1}.0.0`;
  }
  if (messages.some(msg => /^feat(?:\([^)]+\))?:/.test(subject(msg)))) return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

const header = '# Changelog\n\n';
const pendingHeading = /^## (?:\[Unreleased\]|Unreleased(?: \(distribution patch ([\d.]+)\))?)\n/;

export function distributionPatch(text: string) {
  if (!text.startsWith(header)) return;
  return text.slice(header.length).match(pendingHeading)?.[1];
}

export function changelog(text: string, version: string, date: string, messages: string[]) {
  assert(text.startsWith(header), 'Unexpected changelog heading');
  const entries = text.slice(header.length);
  const pending = entries.match(pendingHeading);
  const end = pending ? entries.indexOf('\n## ') : 0;
  const notes = pending && entries.slice(pending[0].length, end < 0 ? undefined : end).trim();
  if (pending?.[1]) {
    assert.equal(pending[1], version, 'Distribution request must match the next patch');
    assert(!messages.length, 'Review application changes before requesting a distribution patch');
    assert(notes, 'Distribution patches require release notes');
  }
  const history = pending ? (end < 0 ? '' : entries.slice(end + 1)) : entries;
  const summary = notes || messages.map(msg => `- ${subject(msg)}`).join('\n');
  return `${header}## [${version}](https://github.com/${repo}/releases/tag/v${version}) · ${date}\n\n${summary}\n\n${history}`;
}

export function downloads(readme: string, version: string) {
  const start = readme.indexOf('### Native downloads\n');
  const end = readme.indexOf('\n### ', start + 1);
  assert(start >= 0 && end > start, 'Missing native downloads section');
  const section = readme.slice(start, end).replace(/\bv\d+\.\d+\.\d+\b/g, `v${version}`);
  assert.equal(section.split(`/releases/download/v${version}/`).length - 1, 8, 'Expected eight download links');
  return readme.slice(0, start) + section + readme.slice(end);
}

function git(...args: string[]) {
  return execFileSync('git', args, { encoding: 'utf8' });
}

function read(ref: string, file: string) {
  return git('show', `${ref}:${file}`);
}

function manifest(ref: string): Manifest {
  return JSON.parse(read(ref, 'package.json'));
}

function plan(ref: string) {
  const current = manifest(ref);
  stable(current.version);
  const tag = `v${current.version}`;
  // A release merge updates the manifest before the seven builds finish and create its tag.
  if (!git('tag', '--list', tag, '--merged', ref).trim()) return;
  const files = git('diff', '--name-only', '--no-renames', '-z', tag, ref).split('\0');
  const paths = applicationFiles(files, manifest(tag), current);
  const log = read(ref, 'CHANGELOG.md');
  if (!paths.length && !distributionPatch(log)) return;
  const messages = paths.length
    ? git('log', '--first-parent', '-z', '--format=%B', `${tag}..${ref}`, '--', ...paths).split('\0').filter(Boolean)
    : [];
  assert(!paths.length || messages.length, 'Missing application history');
  const latest = execFileSync('npm', ['view', 'sikill@latest', 'version', '--prefer-online'], { encoding: 'utf8' }).trim();
  const version = nextVersion(current.version, latest, messages);
  const entry = changelog(log, version, new Date().toISOString().slice(0, 10), messages);
  return { version, current, entry };
}

function main() {
  const [action, before, head] = process.argv.slice(2);
  const bot = process.env.RELEASE_BOT_ID ?? '';
  if (action === 'authorize') {
    authorize(JSON.parse(readFileSync(0, 'utf8')), before, head, bot);
    return;
  }
  const verify = action === 'verify';
  assert(verify || action === 'prepare');
  if (verify) {
    assert.match(before, /^[a-f0-9]{40}$/);
    if (manifest(before).version === manifest('HEAD').version) return;
    const sha = git('rev-parse', 'HEAD').trim();
    const pulls = execFileSync('gh', ['api', `repos/${repo}/commits/${sha}/pulls`], { encoding: 'utf8' });
    assert(releasePull(JSON.parse(pulls), sha, bot), 'Only a merged release app PR can publish');
    const changed = git('diff', '--name-only', '--no-renames', before, 'HEAD').trim().split('\n');
    assert.deepEqual(changed, releaseFiles, 'Unexpected release PR files');
  }
  const ref = verify ? before : 'HEAD';
  const proposal = plan(ref);
  if (!proposal) {
    assert(!verify, 'No application changes or distribution patch requested');
    return;
  }
  const { version, current } = proposal;
  const pkg = { ...current, version };
  const readme = downloads(read(ref, 'README.md'), version);
  if (verify) {
    assert.deepEqual(manifest('HEAD'), pkg, 'Release version or manifest is stale');
    assert.equal(read('HEAD', 'README.md'), readme, 'Unexpected release download links');
    const [entry] = read('HEAD', 'CHANGELOG.md').slice('# Changelog\n\n'.length).split('\n## ');
    assert(entry.startsWith(`## [${version}](https://github.com/${repo}/releases/tag/v${version}) · `), 'Missing release notes');
    const notes = entry.slice(entry.indexOf('\n') + 1).trim();
    assert(notes, 'Empty release notes');
    writeFileSync('release-notes.md', notes + '\n');
  } else {
    assert(!git('tag', '--list', `v${version}`).trim(), 'Release tag already exists');
    writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
    writeFileSync('README.md', readme);
    writeFileSync('CHANGELOG.md', proposal.entry);
  }
  appendFileSync(process.env.GITHUB_OUTPUT!, `version=${version}\n`);
}

if (import.meta.main) main();
