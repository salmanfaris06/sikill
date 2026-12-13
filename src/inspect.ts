import { stat } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import type { ScanDiagnostic } from './diagnostics';

export type LocalFile = { path: string; label: string; count: number; reason?: string };

// Report filters reuse group objects. A new scan gets new keys, even if the same issue recurs.
export class Inspection {
  #files = new WeakMap<ScanDiagnostic, Map<string, LocalFile>>();

  record(group: ScanDiagnostic, root: string, path: string, reason?: string) {
    let files = this.#files.get(group);
    if (!files) this.#files.set(group, files = new Map());
    path = resolve(path);
    const existing = files.get(path);
    if (existing) { existing.count++; return; }
    const label = join(basename(dirname(root)), basename(root), relative(root, path));
    files.set(path, { path, label, count: 1, reason });
  }

  files(group: ScanDiagnostic) {
    return Array.from(this.#files.get(group)?.values() ?? []);
  }

  async perform(key: 'o' | 'c', file: LocalFile): Promise<string> {
    const copy = key === 'c';
    const value = copy ? file.path : dirname(file.path);
    if (/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(value)) return 'Unsafe path characters.';
    try {
      if (!copy && !(await stat(value)).isDirectory()) return 'Folder unavailable.';
      let cmd: string[];
      if (process.platform === 'win32') {
        // Never interpolate a filename into PowerShell source.
        const action = copy ? 'Set-Clipboard -Value $p' : `Start-Process "$env:SystemRoot\\explorer.exe" -ArgumentList ('"' + $p + '"')`;
        cmd = [join(process.env.SystemRoot!, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), '-NoProfile', '-NonInteractive', '-Command',
        `$ErrorActionPreference='Stop'; [Console]::InputEncoding=[Text.Encoding]::UTF8; $p=[Console]::In.ReadToEnd(); ${action}`];
      } else if (!copy) cmd = [process.platform === 'darwin' ? 'open' : 'xdg-open', value];
      else if (process.platform === 'darwin') cmd = ['pbcopy'];
      else if (process.env.WAYLAND_DISPLAY && Bun.which('wl-copy')) cmd = ['wl-copy'];
      else if (Bun.which('xclip')) cmd = ['xclip', '-selection', 'clipboard'];
      else cmd = ['xsel', '--clipboard', '--input'];
      const child = Bun.spawn(cmd, {
        stdin: copy || process.platform === 'win32' ? Buffer.from(value) : 'ignore',
        stdout: 'ignore', stderr: 'ignore', timeout: 5000,
      });
      if (await child.exited === 0) return copy ? 'Full path copied.' : 'Folder requested.';
    } catch {
      // A failed OS command can include the full path in its error message.
    }
    return copy ? 'Clipboard unavailable.' : 'Cannot open folder.';
  }
}
