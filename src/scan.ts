import { Database } from 'bun:sqlite';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, realpath, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { digest, skillName, sourceKey } from './identity';
import type { Session, Snapshot } from './model';
import { parseSession } from './parse';

export type ScanOptions = {
  sessions: string;
  database: string;
  roots: { dir: string; project: string | null; optional?: boolean }[];
};

function ioError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error &&
    ['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'EBUSY', 'ELOOP', 'EIO'].includes(String(error.code));
}

async function inventory(roots: ScanOptions['roots'], snapshot: Snapshot, signal?: AbortSignal) {
  const seen = new Set<string>();
  const aliases = new Map<string, string>();
  for (const root of roots) {
    signal?.throwIfAborted();
    let entries;
    try {
      entries = await readdir(root.dir, { withFileTypes: true });
    } catch (error) {
      if (!ioError(error)) throw error;
      if (!root.optional || error.code !== 'ENOENT') snapshot.warnings++;
      continue;
    }
    for (const entry of entries) {
      signal?.throwIfAborted();
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      const file = join(root.dir, entry.name, 'SKILL.md');
      try {
        const target = await realpath(file);
        const source = sourceKey(target);
        aliases.set(sourceKey(file), source);
        if (seen.has(source) || !(await stat(target)).isFile()) continue;
        const header = await Bun.file(target).slice(0, 16384).text();
        const yaml = /^\uFEFF?---\s*\r?\n([\s\S]*?)\r?\n---(?:\s|$)/.exec(header)?.[1];
        let name = skillName(entry.name);
        if (yaml) {
          const meta = Bun.YAML.parse(yaml) as { name?: unknown; enabled?: unknown } | null;
          if (meta?.enabled === false) continue;
          name = skillName(meta?.name) ?? name;
        }
        if (!name) { snapshot.warnings++; continue; }
        seen.add(source);
        snapshot.inventory.push({ name, source, project: root.project });
      } catch (error) {
        if (error instanceof SyntaxError || ioError(error)) {
          if (!(ioError(error) && error.code === 'ENOENT')) snapshot.warnings++;
        } else throw error;
      }
    }
  }
  snapshot.inventory.sort((a, b) => a.name.localeCompare(b.name));
  for (const session of snapshot.sessions) {
    for (const load of session.loads) load.source = aliases.get(load.source) ?? load.source;
  }
}

export async function scan(options: ScanOptions, signal?: AbortSignal): Promise<Snapshot> {
  signal?.throwIfAborted();
  const snapshot: Snapshot = { sessions: [], inventory: [], warnings: 0 };
  const root = resolve(options.sessions);
  const scope = digest(root);
  await mkdir(dirname(options.database), { recursive: true, mode: 0o700 });
  const db = new Database(options.database, { create: true });
  try {
    db.exec(`PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS cache (
        scope TEXT, file TEXT, stamp TEXT, facts TEXT NOT NULL, PRIMARY KEY(scope, file)
      ) WITHOUT ROWID`);
    const previous = new Map(db.query<{ file: string; stamp: string }, [string]>(
      'SELECT file, stamp FROM cache WHERE scope = ?').all(scope).map(row => [row.file, row.stamp]));
    const get = db.query<{ facts: string }, [string, string]>('SELECT facts FROM cache WHERE scope = ? AND file = ?');
    const save = db.prepare('INSERT OR REPLACE INTO cache VALUES (?, ?, ?, ?)');
    const discard = db.prepare('DELETE FROM cache WHERE scope = ? AND file = ?');
    let complete = true;

    async function visit(dir: string, depth: number) {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch (error) {
        if (!ioError(error)) throw error;
        complete = false;
        if (depth === 0 && error.code !== 'ENOENT') throw new Error('Cannot read the session directory. Check --sessions and read permissions.');
        snapshot.warnings++;
        return;
      }
      for (const entry of entries) {
        signal?.throwIfAborted();
        const file = join(dir, entry.name);
        if (entry.isDirectory()) { await visit(file, depth + 1); continue; }
        if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue;
        const key = digest(file);
        const oldStamp = previous.get(key);
        previous.delete(key);
        try {
          const info = await stat(file, { bigint: true });
          // Invalidate cached facts when the extraction rules change, not just the file.
          const stamp = `3:${info.size}:${info.mtimeNs}:${info.ctimeNs}`;
          const cached = stamp === oldStamp ? get.get(scope, key) : null;
          if (cached) {
            snapshot.sessions.push(JSON.parse(cached.facts));
            continue;
          }
          const stream = createReadStream(file, { encoding: 'utf8', signal });
          let session: Session | null;
          try {
            session = await parseSession(createInterface({ input: stream, crlfDelay: Infinity }), depth >= 2);
          } finally {
            stream.destroy();
          }
          if (!session) {
            snapshot.warnings++;
            discard.run(scope, key);
            continue;
          }
          snapshot.sessions.push(session);
          save.run(scope, key, stamp, JSON.stringify(session));
        } catch (error) {
          if (!ioError(error)) throw error;
          snapshot.warnings++;
        }
      }
    }
    await visit(root, 0);
    signal?.throwIfAborted();
    if (complete && previous.size) db.transaction(() => {
      for (const key of previous.keys()) discard.run(scope, key);
    })();
  } finally {
    db.close(true);
  }
  await inventory(options.roots, snapshot, signal);
  return snapshot;
}
