#!/usr/bin/env node
import '../src/libc';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const load = createRequire(import.meta.url);
const { optionalDependencies } = load('./package.json');
const { platform, arch } = process;
const musl = platform === 'linux' && process.env.OPENTUI_LIBC === 'musl';
const name = `@salmanfarisy/sikill-${platform}-${arch}${musl ? '-musl' : ''}`;
const version = optionalDependencies[name];
if (!version) {
  console.error(`Sikill: unsupported platform ${platform} ${arch}. Check the native builds on GitHub.`);
  process.exit(1);
}

let manifest: string;
try {
  manifest = load.resolve(`${name}/package.json`);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') throw error;
  console.error(`Sikill: missing ${name}@${version}. Reinstall sikill with optional dependencies enabled.`);
  process.exit(1);
}
if (load(manifest).version !== version) {
  console.error(`Sikill: expected ${name}@${version}. Reinstall sikill to update the native executable.`);
  process.exit(1);
}
const executable = join(dirname(manifest), platform === 'win32' ? 'sikill.exe' : 'sikill');
const result = spawnSync(executable, process.argv.slice(2), { stdio: 'inherit' });
if (result.error) {
  console.error(`Sikill: cannot start ${name} (${(result.error as NodeJS.ErrnoException).code}). Reinstall sikill.`);
}
if (result.signal) process.kill(process.pid, result.signal);
process.exitCode = result.status ?? 1;
