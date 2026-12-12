import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const base = 'node_modules/@opentui';
const native = `core-${process.platform}-${process.arch}`;
const output = 'dist/licenses';
await mkdir(output, { recursive: true });
await copyFile('LICENSE', 'dist/LICENSE');
await copyFile(join(base, 'core', 'LICENSE'), join(output, 'LICENSE-OPENTUI'));
for (const dir of await readdir(base)) {
  if (dir !== native && dir !== `${native}-musl`) continue;
  for (const name of await readdir(join(base, dir))) {
    if (/^(LICENSE|PATENTS|AUTHORS|FFMPEG-SOURCE)/.test(name)) {
      await copyFile(join(base, dir, name), join(output, name));
    }
  }
}
