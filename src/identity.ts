import { createHash } from 'node:crypto';
import { posix } from 'node:path';

export function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

// Logs may have been moved between platforms. Never resolve paths from a transcript on disk.
function canonical(path: string): string {
  const unix = posix.normalize(path.replaceAll('\\', '/')).replace(/\/$/, '');
  return /^[A-Za-z]:/.test(unix) || path.startsWith('\\\\') ? unix.toLowerCase() : unix;
}

export function projectKey(cwd: string): string {
  const path = canonical(cwd);
  const label = posix.basename(path).replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 48);
  return `${label || 'root'}#${digest(path).slice(0, 8)}`;
}

export function sourceKey(file: string): string {
  const path = canonical(file);
  const provider = path.split('/').reverse().find(part =>
    ['.agents', '.omp', '.claude', '.codex', '.opencode', 'managed-skills'].includes(part));
  return `${provider ?? 'lokal'}#${digest(path).slice(0, 10)}`;
}

export function skillName(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 160) return null;
  return /^[\p{L}\p{N}_@-][\p{L}\p{N}_.@~-]*(?:\/[\p{L}\p{N}_@-][\p{L}\p{N}_.@~-]*)?$/u.test(raw) ? raw : null;
}
