import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const registry = 'https://registry.npmjs.org';

async function integrity(stream: AsyncIterable<Uint8Array>) {
  const hash = createHash('sha512');
  for await (const chunk of stream) hash.update(chunk);
  return `sha512-${hash.digest('base64')}`;
}

async function verify(file: string, version: string) {
  const { name } = JSON.parse(execFileSync('tar', ['-xOf', file, 'package/package.json'], { encoding: 'utf8' }));
  const digest = await integrity(createReadStream(file));
  const latest = `${registry}/${encodeURIComponent(name)}/latest`;
  // Registry metadata can arrive before the tarball. Only repeat reads, never publication.
  for (let attempt = 0; attempt < 30; attempt++) {
    if (attempt) await delay(20_000);
    const response = await fetch(latest, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(30_000) });
    if (response.status === 404) continue;
    assert(response.ok, `${name} metadata: HTTP ${response.status}`);
    const pkg = await response.json();
    if (pkg.version !== version || !pkg.dist.attestations?.provenance) continue;
    assert.equal(pkg.name, name);
    assert.equal(pkg.dist.integrity, digest, `${name} registry integrity mismatch`);
    assert.equal(new URL(pkg.dist.tarball).origin, registry);
    const archive = await fetch(pkg.dist.tarball, { redirect: 'error', signal: AbortSignal.timeout(120_000) });
    if (archive.status === 404) continue;
    assert(archive.ok && archive.body, `${name} tarball: HTTP ${archive.status}`);
    assert.equal(await integrity(archive.body), digest, `${name} download integrity mismatch`);
    console.log(`Verified ${name}@${version}: latest, provenance metadata and tarball SHA-512.`);
    return;
  }
  throw new Error(`Check npm propagation for ${name}@${version} before attempting another release`);
}

const [version, ...archives] = process.argv.slice(2);
assert.equal(archives.length, 8);
await Promise.all(archives.map(file => verify(file, version)));
