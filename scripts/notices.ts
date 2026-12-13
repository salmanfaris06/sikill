import '../src/libc';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const base = 'node_modules/@opentui';
const musl = process.platform === 'linux' && process.env.OPENTUI_LIBC === 'musl';
const native = join(base, `core-${process.platform}-${process.arch}${musl ? '-musl' : ''}`);
const notices = (await readdir(native)).filter(name => /^(LICENSE|PATENTS|AUTHORS|FFMPEG-SOURCE)/.test(name));
if (!notices.some(name => name.startsWith('LICENSE'))) throw new Error(`Missing license in ${native}`);
const output = 'dist/licenses';
await mkdir(output, { recursive: true });
await copyFile('LICENSE', 'dist/LICENSE');
await copyFile(join(base, 'core', 'LICENSE'), join(output, 'LICENSE-OPENTUI'));
await copyFile(join(base, 'react', 'LICENSE'), join(output, 'LICENSE-OPENTUI-REACT'));
await copyFile('src/ui/LICENSE-TERMCN', join(output, 'LICENSE-TERMCN'));
await copyFile('node_modules/cli-spinners/license', join(output, 'LICENSE-CLI-SPINNERS'));
for (const name of ['react', 'react-reconciler', 'scheduler']) {
  await copyFile(join('node_modules', name, 'LICENSE'), join(output, `LICENSE-${name.toUpperCase()}`));
}
for (const name of notices) await copyFile(join(native, name), join(output, name));
