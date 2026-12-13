import { Database } from 'bun:sqlite';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { createGunzip, createZstdDecompress } from 'node:zlib';
import { digest } from './identity';
import { parseSession } from './parse';
import { object } from './records';
import { parseTranscript } from './transcript';

export async function skillHeader(file: string) {
  if ((await stat(file)).isFile()) return Bun.file(file).slice(0, 16384).text();
}

async function* lines(file: string, signal?: AbortSignal) {
  const decoder = /\.gz$/i.test(file) ? createGunzip()
    : /\.zstd?$/i.test(file) ? createZstdDecompress() : undefined;
  const input = createReadStream(file, { signal });
  if (decoder) input.on('error', error => decoder.destroy(error));
  const stream = decoder ? input.pipe(decoder) : input;
  try {
    for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
      signal?.throwIfAborted();
      if (line.trim()) yield line;
    }
  } catch (error) {
    signal?.throwIfAborted();
    if (!decoder || error === input.errored) throw error;
    throw new SyntaxError('Invalid compressed transcript.');
  } finally {
    decoder?.destroy();
    input.destroy();
  }
}

async function* records(file: string, signal?: AbortSignal) {
  if (/\.(?:json|chat)$/i.test(file)) {
    const data: unknown = await Bun.file(file).json();
    if (Array.isArray(data)) { yield* data; return; }
    const row = object(data);
    if (Array.isArray(row.messages)) {
      const subagent = object(row.source).subagent;
      yield {
        type: 'session', id: row.sessionId ?? row.session_id ?? row.id, cwd: row.cwd ?? row.workspace_root ?? row.working_dir,
        provider: row.provider_key ?? row.provider,
        timestamp: row.startTime ?? row.timestamp ?? row.createdAt, model: row.model,
        isSidechain: row.isSidechain, agentId: row.agentId, source: subagent === undefined ? undefined : { subagent },
        forkTrigger: row.forkTrigger, forkedAt: row.forkedAt, parentSession: row.parentSession, branchOf: row.branchOf,
      };
      yield* row.messages;
    } else yield row;
    return;
  }
  for await (const line of lines(file, signal)) {
    try { yield JSON.parse(line); }
    catch (error) { if (!(error instanceof SyntaxError)) throw error; yield null; }
  }
}

// Usage mirrors have no instruction bodies. Verify that a local record is readable without
// promoting arbitrary strings, model names or file names to skill evidence.
export async function usageAvailable(file: string, signal?: AbortSignal) {
  if (/\.(?:db|sqlite3?)$/i.test(file)) {
    const db = new Database(file, { readonly: true });
    try { return !!db.query("SELECT 1 FROM sqlite_schema WHERE type = 'table' LIMIT 1").get(); }
    finally { db.close(); }
  }
  if (/\.(?:csv|log)$/i.test(file)) {
    for await (const line of lines(file, signal)) return !/\.csv$/i.test(file) || /(?:model|tokens)/i.test(line);
    return false;
  }
  for await (const row of records(file, signal)) {
    if (row === null) throw new SyntaxError('Invalid usage record.');
    if (row && typeof row === 'object') return true;
  }
  return false;
}

export async function fileSession(agent: string, file: string, options: {
  nested: boolean;
  signal?: AbortSignal;
  portable: boolean;
  journal?: string;
  rejectHeader?: (reason: string) => void;
  aliases: ReadonlyMap<string, string>;
}) {
  const { nested, signal, portable, journal, rejectHeader, aliases } = options;
  if (!portable && agent === 'omp' && /\.jsonl$/i.test(file)) return parseSession(lines(file, signal), nested, rejectHeader, aliases);
  async function* transcript() {
    yield* records(file, signal);
    if (journal) yield* records(journal, signal);
  }
  return parseTranscript(agent, transcript(), digest(file).slice(0, 24), nested, signal, aliases);
}
