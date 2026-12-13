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
  const list = db.query<{ file: string; stamp: string }, [string]>('SELECT file, stamp FROM cache WHERE scope = ?');
  const get = db.query<{ facts: string }, [string, string]>('SELECT facts FROM cache WHERE scope = ? AND file = ?');
  const save = db.prepare('INSERT OR REPLACE INTO cache VALUES (?, ?, ?, ?)');
  const discard = db.prepare('DELETE FROM cache WHERE scope = ? AND file = ?');

  return function forScope(scope: string) {
    const previous = new Map(list.all(scope).map(row => [row.file, row.stamp]));
    return {
      async read(file: string, nested: boolean, journal: string | undefined, parse: () => Promise<Session | null>) {
        const key = digest(file);
        const old = previous.get(key);
        previous.delete(key);
        let current = `${version}:${await stamp(file)}:${Number(nested)}`;
        if (journal) current += `:${await stamp(journal)}`;
        if (current === old) {
          const row = get.get(scope, key);
          const session = row && decode(row.facts);
          if (session) return session;
        }
        const session = await parse();
        if (session) save.run(scope, key, current, JSON.stringify(session));
        else if (old) discard.run(scope, key);
        return session;
      },
      removeMissing() {
        if (previous.size) db.transaction(() => {
          for (const key of previous.keys()) discard.run(scope, key);
        })();
      },
    };
  };
}
