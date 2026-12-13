import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packNpm, platforms } from './npm';

const { main, binary } = await packNpm();
const dir = await mkdtemp(join(tmpdir(), 'sikill npm '));
const downloads = new Set<string>();
// Serve the same metadata as a full release, but only the two local tarballs.
const registry = Bun.serve({
  hostname: '127.0.0.1', port: 0,
  fetch(request) {
    const url = new URL(request.url);
    const path = decodeURIComponent(url.pathname.slice(1));
    const pkg = [main.manifest, ...platforms].find(p => p.name === path);
    if (pkg) {
      const { name, version } = pkg;
      const integrity = name === main.manifest.name ? main.integrity : binary.integrity;
      const dist = { tarball: `${url.origin}/${name}.tgz`, integrity };
      return Response.json({ name, 'dist-tags': { latest: version }, versions: { [version]: { ...pkg, dist } } });
    }
    if (path.endsWith('.tgz')) {
      downloads.add(path);
      const tarball = [main, binary].find(p => `${p.manifest.name}.tgz` === path);
      if (tarball) return new Response(Bun.file(tarball.path));
    }
    return new Response(null, { status: 404 });
  },
});

try {
  const home = join(dir, 'home');
  await mkdir(home);
  await mkdir(join(dir, 'sessions'));
  await mkdir(join(dir, 'skills', 'demo'), { recursive: true });
  await writeFile(join(dir, 'skills', 'demo', 'SKILL.md'), '# Demo');
  const inputs = ['--sessions', 'sessions', '--skills', 'skills', '--db', join('cache', 'sample.sqlite')];
  const registryUrl = registry.url.href;
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, TMPDIR: dir, TEMP: dir, TMP: dir,
    npm_config_registry: registryUrl, npm_config_cache: join(dir, 'npm-cache'),
    npm_config_audit: 'false', npm_config_update_notifier: 'false', npm_config_ignore_scripts: 'true',
    BUN_CONFIG_REGISTRY: registryUrl, BUN_INSTALL_CACHE_DIR: join(dir, 'bun-cache'),
  };
  const reference = Bun.spawnSync([process.execPath, 'src/cli.ts', '--help']);
  assert.equal(reference.exitCode, 0);
  // On Windows Bun 1.4.4, bunx.exe can re-enter itself when it spawns `bun add`.
  // Use the equivalent `bun x` for the cold install and test the shim locally.
  const windows = process.platform === 'win32';
  const bunx = windows ? ['bun', 'x'] : ['bunx'];
  const commands = [['npx', '--yes'], bunx, [...bunx, '--bun']];
  if (windows) commands.push(['bunx'], ['bunx', '--bun']);
  for (const cmd of commands) {
    if (windows && cmd[0] === 'bunx' && cmd.length === 1) {
      const install = Bun.spawn(['bun', 'add', '--ignore-scripts', 'sikill'], { cwd: dir, env, stderr: 'inherit' });
      assert.equal(await install.exited, 0);
    }
    const run = async (args: string[], status = 0) => {
      const prefix = windows && cmd[0] === 'npx' ? ['cmd.exe', '/d', '/c'] : [];
      const proc = Bun.spawn([...prefix, ...cmd, 'sikill', ...args], {
        cwd: dir, env, stdout: 'pipe', stderr: 'pipe', timeout: 60_000,
      });
      const [code, out, err] = await Promise.all([
        proc.exited, new Response(proc.stdout).text(), new Response(proc.stderr).text(),
      ]);
      assert.equal(code, status, `${cmd.join(' ')} sikill ${args.join(' ')}: ${err}`);
      if (status) assert.match(err, /Sikill:/);
      return out;
    };
    downloads.clear();
    assert.equal(await run(['--help']), reference.stdout.toString());
    if (cmd[0] === 'npx' || cmd === bunx) {
      assert.deepEqual(downloads, new Set(['sikill.tgz', `${binary.manifest.name}.tgz`]));
    }
    const report = JSON.parse(await run([...inputs, '--json']));
    assert.equal(report.warnings, 0);
    assert.equal(report.unused[0].name, 'demo');
    await run([...inputs, '--agent', 'invalid'], 1);
    console.log(`${cmd.join(' ')}: help, isolated JSON and invalid input passed`);
  }
} finally {
  await registry.stop(true);
  await rm(dir, { recursive: true, force: true });
}
