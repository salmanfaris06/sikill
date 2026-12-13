import type { Database } from 'bun:sqlite';
import { stat } from 'node:fs/promises';
import { invalidCache } from './diagnostics';
import { digest } from './identity';
import type { Session } from './model';

// Match existing Sikill caches before issuing any write, including table creation.
const schema = `CREATE TABLE cache (
  scope TEXT, file TEXT, stamp TEXT, facts TEXT NOT NULL, PRIMARY KEY(scope, file)
) WITHOUT ROWID`;

function decode(facts: string): Session | null {
  try {
    const session = JSON.parse(facts);
    return typeof session?.id === 'string' && Array.isArray(session.loads) && Array.isArray(session.tasks) ? session : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

export type TranscriptFile = { file: string; nested: boolean; journal?: string };
type CacheEntry = { key: string; stamp: string; known: boolean; session: Session | null };
type Change = { key: string; stamp: string; facts: string | null };

async function stamp(file: string) {
  const { size, mtimeNs, ctimeNs } = await stat(file, { bigint: true });
  return `${size}:${mtimeNs}:${ctimeNs}`;
}

export function sessionCache(db: Database, version: string) {
  db.exec('PRAGMA busy_timeout = 3000; PRAGMA trusted_schema = OFF');
  db.transaction(() => {
    const objects = db.query<{ sql: string }, []>("SELECT sql FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*' LIMIT 2").all();
    if (!objects.length && !db.query<{ page_count: number }, []>('PRAGMA page_count').get()?.page_count) {
      db.exec(schema);
    } else if (objects.length !== 1 || objects[0].sql?.replace(/\s+/g, ' ') !== schema.replace(/\s+/g, ' ')) {
      throw new Error(invalidCache);
    }
  })();
  const list = db.query<{ file: string }, [string]>('SELECT file FROM cache WHERE scope = ?');
  const get = db.query<{ facts: string }, [string, string, string]>('SELECT facts FROM cache WHERE scope = ? AND file = ? AND stamp = ?');
  const save = db.prepare('INSERT OR REPLACE INTO cache VALUES (?, ?, ?, ?)');
  const discard = db.prepare('DELETE FROM cache WHERE scope = ? AND file = ?');

  async function transcriptStamp({ file, nested, journal }: TranscriptFile) {
    let current = `${version}:${await stamp(file)}:${Number(nested)}`;
    if (journal) current += `:${await stamp(journal)}`;
    return current;
  }

  // Keep SQLite transactions synchronous. Never hold a lock while reading a transcript.
  const lookup = db.transaction((scope: string, entries: PromiseSettledResult<CacheEntry>[]) => {
    for (const entry of entries) {
      if (entry.status === 'rejected' || !entry.value.known) continue;
      const row = get.get(scope, entry.value.key, entry.value.stamp);
      if (row) entry.value.session = decode(row.facts);
    }
  });
  const commit = db.transaction((scope: string, changes: Change[], missing?: Set<string>) => {
    for (const { key, stamp, facts } of changes) {
      if (facts === null) discard.run(scope, key);
      else save.run(scope, key, stamp, facts);
    }
    if (missing) for (const key of missing) discard.run(scope, key);
  });

  return function forScope(scope: string) {
    const previous = new Set<string>();
    for (const row of list.iterate(scope)) previous.add(row.file);
    const changes: Change[] = [];
    let chars = 0;
    return {
      async read(files: TranscriptFile[]) {
        const entries = await Promise.allSettled(files.map(async (transcript): Promise<CacheEntry> => {
          const key = digest(transcript.file);
          const known = previous.delete(key);
          return { key, stamp: await transcriptStamp(transcript), known, session: null };
        }));
        lookup(scope, entries);
        return entries;
      },
      async revalidate(file: TranscriptFile, entry: CacheEntry) {
        const current = await transcriptStamp(file);
        if (current !== entry.stamp) {
          entry.stamp = current;
          entry.session = null;
        }
      },
      store({ key, stamp, known }: CacheEntry, session: Session | null) {
        if (!session && !known) return;
        // Attribution mutates session IDs, so serialize before returning to the scanner.
        const facts = session && JSON.stringify(session);
        changes.push({ key, stamp, facts });
        chars += facts?.length ?? 0;
        if (changes.length >= 64 || chars >= 1_048_576) {
          commit(scope, changes);
          changes.length = chars = 0;
        }
      },
      finish(complete: boolean) {
        if (changes.length || (complete && previous.size)) commit(scope, changes, complete ? previous : undefined);
      },
    };
  };
}
