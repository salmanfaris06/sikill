import { Database } from 'bun:sqlite';
import { mkdir, readdir, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { digest, projectKey, skillName, sourceKey } from './identity';
import { object } from './records';
import type { AgentStatus, Session, Snapshot } from './model';
import type { AgentCatalog, Source } from './agents';
import { sessionCache, type TranscriptFile } from './cache';
import { databaseSessions } from './databases';
import { fileSession, skillHeader, usageAvailable } from './files';
import { scanIssues, type ScanDiagnostic } from './diagnostics';
import type { Inspection } from './inspect';

export type ScanOptions = {
  inspection?: Inspection;
  sessions: string | AgentCatalog;
  explicit?: boolean;
  filter?: ReadonlySet<string>;
  database: string;
  roots: { dir: string; project: string | null; optional?: boolean }[];
};

const batchSize = 32;

function ioError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error &&
    ['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'EBUSY', 'ELOOP', 'EIO'].includes(String(error.code));
}

async function inventory(roots: ScanOptions['roots'], snapshot: Snapshot,
  warn: (code: ScanDiagnostic['code'], root: string, file: string, agent?: AgentStatus, reason?: string) => void, signal?: AbortSignal) {
  const seen = new Set<string>();
  const aliases = new Map<string, string>();
  for (const root of roots) {
    signal?.throwIfAborted();
    let entries;
    try {
      entries = await readdir(root.dir, { withFileTypes: true });
    } catch (error) {
      if (!ioError(error)) throw error;
      if (!root.optional || error.code !== 'ENOENT') warn('skill-directory', root.dir, root.dir, undefined, error.code);
      continue;
    }
    for (let start = 0; start < entries.length; start += batchSize) {
      signal?.throwIfAborted();
      const batch = entries.slice(start, start + batchSize);
      const reads = new Map<string, Promise<string | undefined>>();
      const headers = await Promise.allSettled(batch.map(async entry => {
        if (!entry.isDirectory() && !entry.isSymbolicLink()) return;
        const file = join(root.dir, entry.name, 'SKILL.md');
        const target = await realpath(file);
        const source = sourceKey(target);
        const alias = sourceKey(file);
        if (alias !== source) aliases.set(alias, source);
        if (seen.has(source)) return;
        let read = reads.get(source);
        if (!read) {
          read = skillHeader(target);
          reads.set(source, read);
        }
        const header = await read;
        if (header !== undefined) return { source, header };
      }));
      signal?.throwIfAborted();
      // The first valid path in directory order owns the installation, not the fastest read.
      for (const [i, result] of headers.entries()) {
        const entry = batch[i];
        try {
          if (result.status === 'rejected') throw result.reason;
          if (!result.value || seen.has(result.value.source)) continue;
          const { source, header } = result.value;
          const yaml = /^\uFEFF?---\s*\r?\n([\s\S]*?)\r?\n---(?:\s|$)/.exec(header)?.[1];
          let name = skillName(entry.name);
          if (yaml) {
            const meta = Bun.YAML.parse(yaml) as { name?: unknown; enabled?: unknown } | null;
            if (meta?.enabled === false) continue;
            name = skillName(meta?.name) ?? name;
          }
          if (!name) { warn('skill-name', root.dir, join(root.dir, entry.name, 'SKILL.md')); continue; }
          seen.add(source);
          snapshot.inventory.push({ name, source, project: root.project });
        } catch (error) {
          const file = join(root.dir, entry.name, 'SKILL.md');
          if (error instanceof SyntaxError) warn('skill-yaml', root.dir, file);
          else if (!ioError(error)) throw error;
          else if (error.code !== 'ENOENT') warn('skill-read', root.dir, file, undefined, error.code);
        }
      }
    }
  }
  snapshot.inventory.sort((a, b) => a.name.localeCompare(b.name));
  return aliases;
}

export async function scan(options: ScanOptions, signal?: AbortSignal): Promise<Snapshot> {
  signal?.throwIfAborted();
  const explicit = typeof options.sessions === 'string' || options.explicit;
  const database = resolve(options.database);
  const catalog: AgentCatalog = typeof options.sessions === 'string'
    ? { omp: { name: 'Oh My Pi', sources: [{ dir: options.sessions, pattern: /\.jsonl$/i }] } } : options.sessions;
  const agents = new Map<string, AgentStatus>();
  for (const [id, { name }] of Object.entries(catalog)) {
    agents.set(id, { id, name, files: 0, sessions: 0, loads: 0, warnings: 0, status: 'not-found' });
  }
  const selected = [...agents.values()].filter(agent => !options.filter || options.filter.has(agent.id));
  const snapshot: Snapshot = { sessions: [], inventory: [], warnings: 0, diagnostics: [], agents: selected };
  const groups = new Map<string, ScanDiagnostic>();
  function warn(code: ScanDiagnostic['code'], root: string, file: string, agent?: AgentStatus, reason?: string) {
    if (agent) agent.warnings++;
    snapshot.warnings++;
    const key = `${agent?.id ?? ''}:${code}`;
    let group = groups.get(key);
    if (!group) {
      group = { agent: agent?.id ?? null, code, count: 0, ...scanIssues[code] };
      groups.set(key, group);
    }
    group.count++;
    options.inspection?.record(group, root, file, reason);
  }
  const scanned = new Set<string>();
  const scopes = new Set<string>();
  const seen = new Map<string, number>();
  const legacy = new Map<string, Session>();
  const aliases = await inventory(options.roots, snapshot, warn, signal);
  // Alias targets affect which loads reset task evidence, even for unchanged logs.
  const version = '6' + (aliases.size ? `:${digest(JSON.stringify([...aliases].sort()))}` : '');
  await mkdir(dirname(options.database), { recursive: true, mode: 0o700 });
  const db = new Database(options.database, { create: true });
  try {
    const cacheFor = sessionCache(db, version);
    function include(owner: AgentStatus, session: Session) {
      const index = seen.get(session.id);
      if (index !== undefined) {
        // OMP resolves copies after project filtering. A native store and its mirror can
        // differ in detail; pick one complete source, never add their counts together.
        if (owner.id === 'omp') snapshot.sessions.push(session);
        else {
          const old = snapshot.sessions[index];
          if (session.loads.length > old.loads.length || (session.loads.length === old.loads.length
            && (old.incomplete && !session.incomplete || old.incomplete === session.incomplete && session.tasks.length > old.tasks.length))) {
            owner.loads += session.loads.length - old.loads.length;
            snapshot.sessions[index] = session;
          }
        }
        return;
      }
      seen.set(session.id, snapshot.sessions.length);
      snapshot.sessions.push(session);
      owner.sessions++;
      owner.loads += session.loads.length;
    }

    async function crushRegistry(agent: AgentStatus, file: string) {
      const { projects } = object(await Bun.file(file).json());
      if (!Array.isArray(projects)) throw new SyntaxError('Invalid Crush registry.');
      for (const item of projects) {
        const { path, data_dir } = object(item);
        if (typeof path !== 'string' || !isAbsolute(path) || typeof data_dir !== 'string' || !data_dir.trim()) continue;
        // Restrict registry discovery to a single local database per project, never a tree.
        if ([path, data_dir].some(value => /^[\\/]{2}|[\x00-\x1f]|(?:^|[\\/])\.\.(?:[\\/]|$)/.test(value))) continue;
        await walk(agent, { dir: resolve(path, data_dir), recursive: false, pattern: /^crush\.db$/i }, projectKey(path));
      }
    }

    async function walk(agent: AgentStatus, source: Source, project?: string) {
      if (source.usageOnly && options.filter && !options.filter.has(agent.id)) return;
      const root = resolve(source.dir);
      const portable = !!options.explicit && typeof options.sessions !== 'string';
      const parts = !explicit && agent.id === 'opencode' && /[\\/]storage[\\/](?:part|message)$/i.test(root);
      const client = source.format === 'codex' ? 'codex' : agent.id;
      const scope = digest(client === 'omp' && !portable ? root : `${client}:${root}:${source.pattern}`);
      if (scopes.has(scope)) return;
      scopes.add(scope);
      const cache = cacheFor(scope);
      let complete = true;

      function attribute(sessions: Session[], fileCount: number) {
        const counted = sessions.length > 1 ? new Set<string>() : undefined;
        for (const session of sessions) {
          const id = explicit ? agent.id : session.agent ?? client;
          const owner = agents.get(id);
          if (!owner || (options.filter && !options.filter.has(id))) continue;
          if (!counted?.has(id)) {
            owner.files += fileCount;
            counted?.add(id);
          }
          if (project && session.project === '?') session.project = project;
          session.agent = id;
          if (id !== 'omp') session.id = `${id}:${session.id}`;
          if (!parts) {
            include(owner, session);
            continue;
          }
          // Legacy OpenCode files lack task boundaries. Prefer migrated database sessions.
          const previous = legacy.get(session.id);
          if (previous) {
            previous.loads.push(...session.loads);
            if (previous.project === '?') previous.project = session.project;
          } else {
            session.tasks = [];
            legacy.set(session.id, session);
          }
        }
      }

      const pending: TranscriptFile[] = [];
      async function readTranscripts() {
        const entries = await cache.read(pending);
        let parsed = false;
        // Preserve discovery order for duplicates and parse only one uncached log at a time.
        for (const [i, entry] of entries.entries()) {
          signal?.throwIfAborted();
          const { file, nested, journal } = pending[i];
          let reason: string | undefined;
          let session: Session | null;
          try {
            if (entry.status === 'rejected') throw entry.reason;
            // A previous parse may have taken long enough for a live log or journal to change.
            if (parsed && entry.value.session) {
              await cache.revalidate(pending[i], entry.value);
              signal?.throwIfAborted();
            }
            session = entry.value.session;
            if (!session) {
              parsed = true;
              session = await fileSession(client, file, {
                nested, signal, portable, journal, aliases,
                rejectHeader: options.inspection && client === 'omp' ? message => { reason = message; } : undefined,
              });
              cache.store(entry.value, session);
            }
          } catch (error) {
            signal?.throwIfAborted();
            if (ioError(error)) warn('unreadable-file', root, journal && error.path === journal ? journal : file, agent, error.code);
            else if (error instanceof SyntaxError) warn(/\.(?:zst|zstd|gz)$/i.test(file) ? 'invalid-compression' : 'invalid-transcript', root, file, agent);
            else throw error;
            continue;
          }
          if (session) attribute([session], journal ? 2 : 1);
          else {
            agent.files++;
            agent.status = 'unrecognized';
            if (agent.id === 'omp' || explicit) warn(client === 'omp' && !portable ? 'invalid-header' : 'unrecognized-session', root, file, agent, reason);
          }
        }
        pending.length = 0;
      }

      async function visit(dir: string, prefix: string, depth: number) {
        signal?.throwIfAborted();
        let entries;
        try {
          entries = await readdir(dir, { withFileTypes: true });
        } catch (error) {
          if (!ioError(error)) throw error;
          complete = false;
          if (!depth && !explicit && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return;
          if (!depth && explicit && error.code !== 'ENOENT') throw new Error('Cannot read the session directory. Check --sessions and read permissions.');
          warn(error.code === 'ENOENT' ? 'missing-directory' : 'unreadable-directory', root, dir, agent, error.code);
          return;
        }
        const siblings = agent.id === 'jcode' ? new Set(entries.filter(e => e.isFile()).map(e => e.name)) : undefined;
        for (const entry of entries) {
          signal?.throwIfAborted();
          const name = prefix + entry.name;
          const file = join(dir, entry.name);
          if (entry.isDirectory()) {
            if (source.recursive !== false && depth < (source.maxDepth ?? Infinity)) await visit(file, `${name}/`, depth + 1);
            continue;
          }
          if (!entry.isFile() || !source.pattern.test(name) || file === database) continue;
          if (siblings && /\.journal\.jsonl$/i.test(name) && siblings.has(entry.name.replace(/\.journal\.jsonl$/i, '.json'))) continue;
          const sidecar = siblings && /\.json$/i.test(name) ? entry.name.replace(/\.json$/i, '.journal.jsonl') : undefined;
          const journal = sidecar && siblings?.has(sidecar) ? join(dir, sidecar) : undefined;
          const sqlite = /\.(?:db|sqlite3?)$/i.test(file);
          // MiMo's two clients select disjoint rows from the same database.
          const physical = sqlite && agent.id === 'micode-desktop' ? `desktop:${file}` : file;
          if (scanned.has(physical)) continue;
          scanned.add(physical);
          const registry = source.format === 'crush-registry' && !explicit;
          const usage = source.usageOnly || /\.csv$/i.test(file);
          if (!sqlite && !registry && !usage && source.format !== 'indexeddb') {
            const nested = !!source.nested || (agent.id === 'omp' && depth >= 2) || /(?:^|\/)subagents?\//i.test(name);
            pending.push({ file, nested, journal });
            if (pending.length === batchSize) await readTranscripts();
            continue;
          }
          if (pending.length) await readTranscripts();
          try {
            if (registry) {
              await crushRegistry(agent, file);
              continue;
            }
            if (source.format === 'indexeddb') {
              // Never treat LevelDB byte fragments, deleted keys or stale values as delivered skills.
              const current = (await Bun.file(file).slice(0, 128).text()).trim();
              if (!/^MANIFEST-\d+$/.test(current) || !entries.some(e => e.isFile() && e.name === current)) {
                throw new SyntaxError('Invalid IndexedDB manifest.');
              }
              agent.files++;
              if (agent.status === 'not-found') agent.status = 'unrecognized';
              continue;
            }
            if (usage) {
              if (await usageAvailable(file, signal)) {
                agent.files++;
                if (agent.status === 'not-found') agent.status = 'usage-only';
              }
              continue;
            }
            // A live WAL may change without changing the database stamp. Always read a fresh snapshot.
            const warnings = agent.warnings;
            const sessions = await databaseSessions(agent.id, file, signal, code => warn(code, root, file, agent), aliases);
            if (!sessions.length && agent.warnings > warnings) continue;
            if (!sessions.length) {
              if (agent.id === 'micode' || agent.id === 'micode-desktop') continue;
              agent.files++;
              agent.status = 'unrecognized';
              continue;
            }
            attribute(sessions, 1);
          } catch (error) {
            signal?.throwIfAborted();
            if (ioError(error)) {
              warn('unreadable-file', root, file, agent, error.code);
            } else if (sqlite && error instanceof Error && error.name === 'SQLiteError') {
              const code = 'code' in error ? error.code : undefined;
              warn(code === 'SQLITE_BUSY' || code === 'SQLITE_LOCKED' ? 'database-busy' : 'database-read', root, file, agent);
            } else if (error instanceof SyntaxError) {
              if (source.format === 'crush-registry' && !explicit) warn('invalid-registry', root, file, agent);
              else if (source.format === 'indexeddb') warn('invalid-manifest', root, file, agent);
              else if (source.usageOnly) warn('invalid-usage', root, file, agent);
              else if (sqlite) warn('database-read', root, file, agent);
              else if (/\.(?:zst|zstd|gz)$/i.test(file)) warn('invalid-compression', root, file, agent);
              else warn('invalid-transcript', root, file, agent);
            } else throw error;
          }
        }
      }
      await visit(root, '', 0);
      signal?.throwIfAborted();
      if (pending.length) await readTranscripts();
      signal?.throwIfAborted();
      cache.finish(complete);
    }
    for (const [id, definition] of Object.entries(catalog)) {
      for (const source of definition.sources) await walk(agents.get(id)!, source);
    }
    for (const session of legacy.values()) {
      session.loads.sort((a, b) => a.at - b.at);
      include(agents.get(session.agent!)!, session);
    }
    for (const agent of agents.values()) {
      if (agent.sessions) agent.status = agent.loads ? 'observed' : 'no-evidence';
      else if (agent.warnings && !agent.files) agent.status = 'unreadable';
    }
  } finally {
    db.close(true);
  }
  snapshot.diagnostics = [...groups.values()].sort((a, b) =>
    b.count - a.count || (a.agent ?? '').localeCompare(b.agent ?? '') || a.code.localeCompare(b.code));
  return snapshot;
}
