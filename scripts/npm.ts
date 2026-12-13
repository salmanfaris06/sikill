import '../src/libc';
import assert from 'node:assert/strict';
import { chmod, copyFile, cp, link, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { $, build } from 'bun';
import { name, version, description, license } from '../package.json';

const common = {
  version, license,
  repository: { type: 'git', url: 'git+https://github.com/salmanfaris06/sikill.git' },
};
const targets = [
  'win32-x64', 'darwin-x64', 'darwin-arm64',
  'linux-x64', 'linux-arm64', 'linux-x64-musl', 'linux-arm64-musl',
];
export const platforms = targets.map(target => {
  const [os, cpu, musl] = target.split('-');
  return {
    ...common, name: `@salmanfarisy/sikill-${target}`, description: `Sikill executable for ${target}`,
    os: [os], cpu: [cpu], ...(os === 'linux' && { libc: [musl ? 'musl' : 'glibc'] }),
  };
});
export const launcher = {
  ...common, name, description, type: 'module', bin: { sikill: 'sikill.js' },
  optionalDependencies: Object.fromEntries(platforms.map(pkg => [pkg.name, version])),
};

const output = resolve('dist/npm');

async function pack(dir: string, manifest: typeof launcher | typeof platforms[number], filename: string) {
  await writeFile(join(dir, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
  await copyFile('dist/LICENSE', join(dir, 'LICENSE'));
  const [info] = await $`npm pack --ignore-scripts --json`.cwd(dir).json();
  const path = join(output, filename);
  await rename(join(dir, info.filename), path);
  console.log(`${manifest.name}@${version}: dist/npm/${filename}`);
  return { manifest, path, integrity: info.integrity as string };
}

export async function packNpm() {
  const native = platforms.find(pkg => pkg.os[0] === process.platform && pkg.cpu[0] === process.arch &&
    (!pkg.libc || pkg.libc[0] === (process.env.OPENTUI_LIBC || 'glibc')));
  assert(native, 'No npm package for this platform');
  await mkdir(output, { recursive: true });
  const stage = await mkdtemp(join(output, 'stage-'));
  try {
    const bin = join(stage, 'native');
    await mkdir(bin);
    const file = process.platform === 'win32' ? 'sikill.exe' : 'sikill';
    await link(join('dist', file), join(bin, file));
    await cp('dist/licenses', join(bin, 'licenses'), { recursive: true });
    const binary = await pack(bin, native, `native-${native.name.split('/')[1]}.tgz`);

    const cli = join(stage, 'cli');
    await build({
      entrypoints: ['scripts/npm-launcher.ts'], target: 'node', format: 'esm',
      outdir: cli, naming: 'sikill.js',
    });
    await chmod(join(cli, 'sikill.js'), 0o755);
    await copyFile('README.md', join(cli, 'README.md'));
    const main = await pack(cli, launcher, 'sikill.tgz');
    return { main, binary };
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

if (import.meta.main) await packNpm();
