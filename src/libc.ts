import { existsSync } from 'node:fs';

// OpenTUI selects its native library at import time and defaults to glibc.
// A glibc distribution can also have musl installed as a cross toolchain.
if (process.platform === 'linux' && !process.env.OPENTUI_LIBC) {
  const arm = process.arch === 'arm64';
  const musl = arm ? '/lib/ld-musl-aarch64.so.1' : '/lib/ld-musl-x86_64.so.1';
  const glibc = arm ? '/lib/ld-linux-aarch64.so.1' : '/lib64/ld-linux-x86-64.so.2';
  if (existsSync(musl) && (!existsSync(glibc) || existsSync('/etc/alpine-release'))) {
    process.env.OPENTUI_LIBC = 'musl';
  }
}
