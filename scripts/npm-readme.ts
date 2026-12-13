import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const registry = 'https://registry.npmjs.org/sikill';
const files = ['LICENSE', 'README.md', 'package.json', 'sikill.js'];

type Release = { dist: { integrity: string; tarball: string } };
type Metadata = { 'dist-tags': { latest: string }; versions: Record<string, Release>; readme: string };

async function metadata(): Promise<Metadata> {
  const response = await fetch(registry, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(30_000) });
  assert(response.ok, `npm metadata: HTTP ${response.status}`);
  return await response.json() as Metadata;
}

function patchVersion(latest: string, versions: Record<string, unknown>, source: string) {
  assert(/^\d+\.\d+\.\d+$/.test(latest), 'Expected a stable npm latest version');
  const [major, minor, patch] = latest.split('.');
  const next = `${major}.${minor}.${Number(patch) + 1}`;
  assert(!Object.hasOwn(versions, next), `sikill@${next} is already published`);
  assert(next !== source, `sikill@${next} is reserved for a native release`);
  return next;
}

function integrity(bytes: Buffer) {
  return `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
}

function member(archive: string, file: string) {
  return execFileSync('tar', ['-xOf', archive, `package/${file}`]);
}

function manifest(archive: string) {
  const entries = execFileSync('tar', ['-tf', archive], { encoding: 'utf8' }).trim().split(/\r?\n/);
  assert.deepEqual(entries.sort(), files.map(file => `package/${file}`), 'Unexpected launcher contents');
  const pkg = JSON.parse(member(archive, 'package.json').toString());
  assert.equal(pkg.name, 'sikill');
  assert.deepEqual(pkg.bin, { sikill: 'sikill.js' });
  assert(!pkg.scripts && !pkg.publishConfig, 'Unexpected publish settings');
  return pkg;
}

export function planPatch(data: Metadata, readme: Buffer, source: string, bytes: Buffer) {
  const latest = data['dist-tags'].latest;
  const { dist } = data.versions[latest];
  assert.equal(integrity(bytes), dist.integrity, 'Published launcher failed SHA-512 verification');
  if (data.readme === readme.toString()) return;
  return patchVersion(latest, data.versions, source);
}

async function prepare(data: Metadata, readme: Buffer, source: string) {
  const latest = data['dist-tags'].latest;
  const { dist } = data.versions[latest];
  assert.equal(dist.tarball, `${registry}/-/sikill-${latest}.tgz`);
  const response = await fetch(dist.tarball, { signal: AbortSignal.timeout(30_000) });
  assert(response.ok, `npm launcher: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const version = planPatch(data, readme, source, bytes);
  if (!version) return;
  mkdirSync('dist', { recursive: true });
  const dir = mkdtempSync(resolve('dist', 'npm-readme-'));
  const original = join(dir, 'original.tgz');
  writeFileSync(original, bytes);
  const previous = manifest(original);
  assert.equal(previous.version, latest);
  if (member(original, 'README.md').equals(readme)) return;

  const pkg = { ...previous, version };
  const stage = join(dir, 'package');
  mkdirSync(stage);
  // Read only the expected members. Never unpack paths or execute code from npm.
  writeFileSync(join(stage, 'sikill.js'), member(original, 'sikill.js'), { mode: 0o755 });
  writeFileSync(join(stage, 'LICENSE'), member(original, 'LICENSE'));
  writeFileSync(join(stage, 'README.md'), readme);
  writeFileSync(join(stage, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
  execSync('npm pack --ignore-scripts --silent --pack-destination ..', { cwd: stage });
  const archive = join(dir, `sikill-${version}.tgz`);
  assert.deepEqual(manifest(archive), pkg);
  for (const file of ['sikill.js', 'LICENSE']) assert(member(archive, file).equals(member(original, file)));
  assert(member(archive, 'README.md').equals(readme));
  return archive;
}

async function main() {
  const [action, archive] = process.argv.slice(2);
  // Windows checkouts can add CRLF even when Git and the npm tarball contain LF.
  const readme = process.platform === 'win32'
    ? Buffer.from(readFileSync('README.md', 'utf8').replaceAll('\r\n', '\n'))
    : readFileSync('README.md');
  const source = JSON.parse(readFileSync('package.json', 'utf8')).version;
  if (action === 'prepare') {
    const path = await prepare(await metadata(), readme, source);
    if (path) console.log(path);
    return;
  }
  const { version } = manifest(archive);
  if (action === 'check') {
    const data = await metadata();
    assert.equal(version, patchVersion(data['dist-tags'].latest, data.versions, source), 'npm latest changed');
    return;
  }
  assert.equal(action, 'verify');
  const digest = integrity(readFileSync(archive));
  // Publication is never retried. The registry may expose metadata before the tarball.
  for (let attempt = 0; attempt < 30; attempt++) {
    if (attempt) await delay(20_000);
    const data = await metadata();
    const published = data.versions[version];
    if (!published || data['dist-tags'].latest !== version) continue;
    assert.equal(published.dist.integrity, digest, 'Registry integrity mismatch');
    if (data.readme !== readme.toString()) continue;
    const response = await fetch(`${registry}/-/sikill-${version}.tgz`, { signal: AbortSignal.timeout(30_000) });
    if (response.status === 404) continue;
    assert(response.ok, `npm download: HTTP ${response.status}`);
    assert.equal(integrity(Buffer.from(await response.arrayBuffer())), digest, 'Download integrity mismatch');
    console.log(`Verified sikill@${version}: latest, README and tarball SHA-512 match.`);
    return;
  }
  throw new Error(`Check npm propagation for sikill@${version} before attempting another release`);
}

if (import.meta.main) await main();
