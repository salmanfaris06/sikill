import { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import { zstdDecompressSync } from 'node:zlib';
import { digest } from './identity';
import type { Session } from './model';
import { items, object, type RecordData as Row } from './records';
import { parseTranscript } from './transcript';

type Records = Iterable<Row | null>;
const decoder = new TextDecoder();

function json(value: unknown, warn?: RecordWarning): unknown {
  if (value instanceof Uint8Array) value = decoder.decode(value);
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    warn?.('record-decode');
    return null;
  }
}

function decode(value: unknown, encoding: unknown, size?: unknown) {
  if (typeof value === 'string' && encoding === 'json') return value;
  if (!(value instanceof Uint8Array)) throw new SyntaxError('Invalid transcript payload.');
  if (encoding === 'identity' || encoding === 'json') return decoder.decode(value);
  if (encoding !== 'zstd') throw new SyntaxError('Unknown transcript encoding.');
  let decoded;
  try { decoded = zstdDecompressSync(value, { maxOutputLength: 64 * 1024 * 1024 }); }
  catch { throw new SyntaxError('Invalid compressed transcript.'); }
  if (typeof size === 'number' && decoded.length !== size) throw new SyntaxError('Invalid transcript size.');
  return decoder.decode(decoded);
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join('\n');
  const part = object(value);
  const body = part.text ?? part.Text ?? (part.type === 'text' ? part.content : undefined);
  return typeof body === 'string' ? body : '';
}

function call(id: unknown, name: unknown, input: unknown, timestamp: unknown) {
  return { role: 'assistant', tool_calls: [{ id, function: { name, arguments: input } }], timestamp };
}

function result(id: unknown, content: unknown, isError: unknown, timestamp: unknown) {
  return { role: 'tool', tool_call_id: id, content, isError, timestamp };
}

// Only literal identifiers from the adapters below enter SQL. Exclude views and virtual tables;
// the schema and stored values are untrusted, even on a read-only connection.
class Store {
  private readonly tables: Set<string>;
  constructor(readonly db: Database, readonly signal?: AbortSignal) {
    db.run('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; BEGIN');
    const tables = db.query<{ name: string }, []>("SELECT name FROM sqlite_schema WHERE type='table' AND rootpage > 0");
    this.tables = new Set(tables.all().map(row => row.name));
  }

  columns(table: string) {
    if (!this.tables.has(table)) return new Set<string>();
    const info = this.db.query<{ name: string }, []>(`PRAGMA table_info(${table})`);
    return new Set(info.all().map(row => row.name));
  }

  *rows(table: string, required: string, optional = '', order = '') {
    const columns = this.columns(table);
    const fields = required.split(' ');
    if (!fields.every(field => columns.has(field))) return;
    for (const field of optional.split(' ')) if (columns.has(field)) fields.push(field);
    const keys = order.split(' ').filter(field => columns.has(field) || field === 'rowid');
    const sql = `SELECT ${fields.join(',')} FROM ${table}` + (keys.length ? ` ORDER BY ${keys.join(',')}` : '');
    for (const row of this.db.query<Row, []>(sql).iterate()) {
      this.signal?.throwIfAborted();
      yield row;
    }
  }

  metadata(table: string, fields: string, key = 'id') {
    const columns = this.columns(table);
    const selected = fields.split(' ').filter(field => columns.has(field));
    if (!columns.has(key) || !selected.length) return;
    return this.db.query<Row, [string]>(`SELECT ${selected.join(',')} FROM ${table} WHERE ${key}=?`);
  }
}

// Consume one ordered SQLite cursor, not one full table scan per session. Adapters can skip
// a session (e.g. the other MiMo surface) without decoding any of its message payloads.
function* grouped(rows: Iterable<Row>, key = 'session_id') {
  const iterator = rows[Symbol.iterator]();
  let next = iterator.next();
  while (!next.done) {
    const id = next.value[key];
    function* take() {
      while (!next.done && next.value[key] === id) {
        const row = next.value;
        next = iterator.next();
        yield row;
      }
    }
    if (typeof id === 'string' && id) yield { id, rows: take() };
    while (!next.done && next.value[key] === id) next = iterator.next();
  }
}

function* openCodeRows(store: Store) {
  const parts = store.columns('part');
  const messages = store.columns('message');
  if (!parts.has('data')) {
    yield* store.rows('message', 'session_id data', 'id time_created', 'session_id time_created id');
    return;
  }
  const join = parts.has('message_id') && messages.has('id') && messages.has('data') && messages.has('session_id');
  if (!parts.has('session_id') && !join) return;
  const session = parts.has('session_id') ? 'p.session_id' : 'm.session_id';
  const time = parts.has('time_created') ? 'p.time_created' : 'NULL';
  const lookup = join ? ' LEFT JOIN message m ON m.id=p.message_id' +
    (parts.has('session_id') ? ' AND m.session_id=p.session_id' : '') : '';
  const sql = `SELECT ${session} AS session_id, ${time} AS time_created, p.data AS part,
    ${join ? 'm.id, m.data' : 'NULL AS id, NULL AS data'} FROM part p${lookup}
    ORDER BY ${session}, ${time}, ${parts.has('id') ? 'p.id' : 'p.rowid'}`;
  for (const row of store.db.query<Row, []>(sql).iterate()) {
    store.signal?.throwIfAborted();
    yield row;
  }
}

function* openCode(rows: Iterable<Row>): Records {
  // Parts can interleave. Cache only the current payload, but emit each message's usage once.
  const emitted = new Set<unknown>();
  let previous: unknown, message: Row = {};
  for (const row of rows) {
    if (row.id == null || row.id !== previous) {
      previous = row.id;
      message = object(json(row.data));
    }
    const role = row.type ?? message.role ?? message.type;
    const model = message.modelID ?? object(message.model).id ?? message.model;
    const timestamp = object(message.time).created ?? row.time_created;
    const part = row.part == null ? undefined : json(row.part);
    if (part === null || (!part && !role)) { yield null; continue; }
    if (role === 'user') {
      const content = part ? object(part).text : message.text ?? message.content;
      if (content && !object(part).synthetic && !object(part).ignored) yield { role, content, timestamp };
      continue;
    }
    if (role && role !== 'assistant') continue;
    if (!emitted.has(row.id) && (part || (Array.isArray(message.content) ? message.content.length : message.content) || message.tool_calls)) {
      if (row.id != null) emitted.add(row.id);
      yield {
        role: 'assistant', model, timestamp, tokens: message.tokens, cost: message.cost,
        providerID: message.providerID, path: message.path, tool_calls: message.tool_calls
      };
    }
    for (const item of part ? [object(part)] : items(message.content)) {
      if (item.type !== 'tool') continue;
      const state = object(item.state);
      const time = object(item.time);
      yield {
        type: 'tool', tool: item.tool ?? item.name, callID: item.callID ?? item.id, model, timestamp: row.time_created ?? timestamp,
        state: { ...state, output: state.output ?? state.content, time: state.time ?? { start: time.created, end: time.completed } },
      };
    }
  }
}

function* hermes(rows: Iterable<Row>): Records {
  for (const row of rows) {
    const { role, content, timestamp } = row;
    if (role === 'tool') {
      const body = object(json(content));
      const error = body.success === false || body.is_error === true || !!body.error || body.content_returned === false;
      const success = body.success === true || body.is_error === false ||
        (typeof body.total_lines === 'number' && body.truncated === false);
      const output = body.content ?? body.output ?? (body.success == null ? content : undefined);
      yield {
        ...result(row.tool_call_id, output, error ? true : success ? false : undefined, timestamp),
        truncated: body.truncated === true || body.truncated_lines === true ||
          (typeof body.truncated_lines === 'number' && body.truncated_lines > 0),
        exitCode: body.exit_code
      };
    } else if (role === 'user' || role === 'assistant') {
      const calls = json(row.tool_calls);
      for (const item of items(calls)) {
        const fn = object(item.function ?? item);
        // skill_view(name, file_path) reads a supporting file, not the skill itself.
        if (fn.name === 'skill_view' && object(json(fn.arguments)).file_path) fn.name = 'skill_resource';
      }
      if (content || calls) yield { role, content, timestamp, tool_calls: calls };
    }
  }
}

function* messageRows(agent: string, rows: Iterable<Row>): Records {
  for (const row of rows) {
    const { role } = row;
    const timestamp = row.created_timestamp ?? row.created_at ?? row.timestamp;
    if (agent === 'copilot') {
      // turns are a text-only index. session_files indicates a reference, not a successful read.
      if (row.user_message) yield { role: 'user', content: row.user_message, timestamp };
      if (row.assistant_response) yield { role: 'assistant', content: row.assistant_response, timestamp };
      continue;
    }
    if (agent === 'devin-cli') {
      const msg = object(json(row.chat_message));
      if (msg.content || msg.tool_calls || msg.tool_call_id) {
        yield { ...msg, timestamp, model: msg.model ?? object(msg.metadata).generation_model };
      }
      continue;
    }
    const content = json(row.content_json ?? row.parts);
    if (content === null) { yield null; continue; }
    for (const block of items(content)) {
      const data = object(block.data);
      if (block.type === 'text' && !data.hidden) {
        yield { role, content: block.text ?? data.text, timestamp, model: row.model };
      } else if (agent === 'goose' && block.type === 'toolRequest' && role === 'assistant') {
        const request = object(block.toolCall);
        const fn = object(request.value);
        if (request.status !== 'success') continue;
        if (fn.name === 'load_skill' && String(object(fn.arguments).name).includes('/')) continue;
        yield call(block.id, fn.name, fn.arguments, timestamp);
      } else if (agent === 'goose' && block.type === 'toolResponse' && role === 'user') {
        const response = object(block.toolResult);
        const payload = object(response.value);
        yield result(block.id, payload.content ?? response.value, response.status !== 'success' || payload.isError === true, timestamp);
      } else if (agent === 'crush' && block.type === 'tool_call' && role === 'assistant') {
        yield call(data.id, data.name, data.input, data.started_at_ms ?? timestamp);
      } else if (agent === 'crush' && block.type === 'tool_result' && role === 'tool') {
        yield result(data.tool_call_id, data.content, data.outcome ? true : data.is_error, data.finished_at_ms ?? timestamp);
      } else if (agent === 'unsloth' && block.type === 'tool-call' && role === 'assistant' && block.result != null) {
        const output = object(block.result);
        const args = object(json(block.args ?? block.argsText));
        let body = output.content ?? output.text ?? block.result;
        if (block.toolName === 'read_skill') {
          if ((args.resource ?? 'SKILL.md') !== 'SKILL.md' || (args.offset ?? 0) !== 0) continue;
          if (typeof body === 'string' && body.startsWith('Skill: ')) {
            const page = /^Skill: ([^\n]+)\nResource: SKILL\.md\nCharacters: 0-(\d+) of (\d+)\n\n/.exec(body);
            if (!page || page[1] !== args.name || page[2] !== page[3]) continue;
            body = body.slice(page[0].length);
          }
        }
        yield call(block.toolCallId, block.toolName, args, timestamp);
        yield result(block.toolCallId, body, !!(block.isError || output.error || output.isError), timestamp);
      }
    }
  }
}

function* zed(messages: unknown): Records {
  for (const msg of items(messages)) {
    const timestamp = msg.timestamp;
    const agent = object(msg.Agent);
    const user = object(msg.User);
    const prompt = user.content ?? (msg.role === 'user' ? msg.segments : undefined);
    if (prompt) yield { role: 'user', content: text(prompt), timestamp };
    for (const item of items(agent.content ?? (msg.role === 'assistant' ? msg.tool_uses : undefined))) {
      const tool = object(item.ToolUse ?? item);
      if (!tool.name || tool.is_input_complete === false) continue;
      const input = object(tool.input);
      yield call(tool.id, tool.name, input.type === 'json' ? input.value : tool.input ?? tool.raw_input, tool.timestamp ?? timestamp);
    }
    for (const [id, raw] of Object.entries(object(agent.tool_results))) {
      const output = object(raw);
      if (output.tool_use_id && output.tool_use_id !== id) continue;
      yield result(id, text(output.content), output.is_error, output.timestamp ?? timestamp);
    }
    for (const output of items(msg.tool_results)) {
      yield result(output.tool_use_id, text(output.content), output.is_error, output.timestamp ?? timestamp);
    }
    if (msg.role && !msg.segments && !msg.tool_uses && !msg.tool_results) yield msg;
  }
}

function* kiro(history: unknown): Records {
  for (const turn of items(history)) {
    const meta = object(turn.request_metadata);
    const timestamp = meta.request_start_timestamp_ms;
    const user = object(object(turn.user).content);
    if (user.Prompt) yield { role: 'user', content: object(user.Prompt).prompt, timestamp };
    for (const output of items(user.ToolUseResults)) {
      yield result(output.tool_use_id, text(output.content), String(output.status).toLowerCase() !== 'success', timestamp);
    }
    const assistant = object(turn.assistant);
    const response = object(assistant.ToolUse ?? assistant.Response);
    if (response.content || response.tool_uses) {
      yield { role: 'assistant', content: response.content, tool_calls: response.tool_uses, timestamp: meta.stream_end_timestamp_ms ?? timestamp };
    }
  }
}

function* bb(rows: Iterable<Row>): Records {
  for (const row of rows) {
    if (row.type !== 'item/completed') continue;
    const item = object(object(json(row.data)).item);
    const timestamp = row.created_at;
    if (item.type === 'userMessage') yield { role: 'user', content: item.content, timestamp };
    if (item.type === 'agentMessage') yield { role: 'assistant', content: item.text, timestamp };
    if (item.type === 'toolCall' && !item.server && !item.truncation) {
      yield call(item.id, item.tool, item.arguments, timestamp);
      yield result(item.id, object(item.result).content ?? item.result, item.status !== 'completed' || !!item.error, timestamp);
    }
    if (item.type === 'commandExecution' && item.status === 'completed') {
      yield call(item.id, 'bash', { command: item.command }, timestamp);
      yield { ...result(item.id, item.aggregatedOutput, item.exitCode !== 0, timestamp), exitCode: item.exitCode, truncated: !!item.truncation };
    }
  }
}

function* openClaw(rows: Iterable<Row>): Records {
  for (const row of rows) {
    const value = row.event_json ?? decode(row.event_zstd, 'zstd', row.event_utf8_bytes);
    const event = json(value);
    const entry = object(event);
    if (!entry.type) { yield null; continue; }
    entry.timestamp ??= object(entry.message).timestamp ?? row.created_at;
    yield entry;
  }
}

// Only independently stored transcripts can be skipped. Live events share parser state.
type RecordWarning = (code: 'archive-digest' | 'record-decode') => void;

function decodeRecord(value: unknown, encoding: unknown, warn?: RecordWarning, sha256?: unknown) {
  if (typeof sha256 === 'string' && (typeof value === 'string' || value instanceof Uint8Array) &&
    createHash('sha256').update(value).digest('hex') !== sha256.toLowerCase()) {
    warn?.('archive-digest');
    return;
  }
  try { return decode(value, encoding); }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    warn?.('record-decode');
  }
}

function* archive(data: string): Records {
  for (const match of data.matchAll(/[^\r\n]+/g)) {
    const event = json(match[0]);
    yield event ? object(event) : null;
  }
}

function* octofriend(rows: Iterable<Row>): Records {
  for (const row of rows) {
    const saved = object(json(row.json));
    if (saved.version !== 'octo-llm-ir/v1') continue;
    const ir = object(saved.ir);
    const timestamp = row.created_at;
    const branch = { uuid: String(row.id), parentUuid: row.parent_id == null ? null : String(row.parent_id) };
    if (ir.role === 'user') {
      yield { ...branch, role: 'user', content: text(ir.content), timestamp };
    } else if (ir.role === 'assistant') {
      const calls = [];
      for (const tool of items(ir.toolCalls)) {
        if (tool.type !== 'tool-call') continue;
        const parsed = object(tool.parsed);
        const input = object(parsed.arguments ?? tool.original ?? parsed);
        calls.push({ id: tool.toolCallId, name: tool.name, arguments: tool.name === 'skill' ? { name: input.skillName } : input });
      }
      yield { ...branch, role: 'assistant', timestamp, tool_calls: calls, usage: ir.usage };
    } else if (ir.toolCall) {
      const failed = ir.role !== 'tool-output' && ir.role !== 'file-read';
      yield { ...branch, ...result(object(ir.toolCall).toolCallId, text(ir.content), failed, timestamp) };
    }
  }
}

function* devinDesktop(rows: Iterable<Row>): Records {
  for (const row of rows) {
    const payload = object(json(row.payload));
    const notification = object(payload.notification ?? payload);
    const update = notification.sessionUpdate ?? row.kind;
    if (update === 'usage_update' || update === 'session_info_update') continue;
    yield { notification: { ...notification, sessionUpdate: update }, timestamp: payload.timestamp ?? notification.timestamp };
  }
}

// Antigravity stores protobuf Steps, not the generation ledger. Read only the documented
// scalar and length-delimited fields (skillsynchq/txcript, docs/formats/antigravity.md).
function field(data: unknown, number: number): Uint8Array | number | undefined {
  if (!(data instanceof Uint8Array)) return;
  let i = 0;
  function integer(bytes: Uint8Array) {
    let value = 0;
    for (let shift = 0; shift < 64 && i < bytes.length; shift += 7) {
      const byte = bytes[i++];
      value += (byte & 127) * 2 ** shift;
      if (byte < 128) return value;
    }
    throw new SyntaxError('Invalid step integer.');
  }
  while (i < data.length) {
    const key = integer(data);
    const wire = key % 8;
    const wanted = Math.floor(key / 8) === number;
    if (wire === 0) {
      const value = integer(data);
      if (wanted) return value;
      continue;
    }
    const size = wire === 2 ? integer(data) : wire === 1 ? 8 : wire === 5 ? 4 : -1;
    if (size < 0 || size > data.length - i) throw new SyntaxError('Invalid step length.');
    if (wanted && wire === 2) return data.subarray(i, i + size);
    i += size;
  }
}

function stringField(data: unknown, number: number) {
  const value = field(data, number);
  return value instanceof Uint8Array ? decoder.decode(value) : undefined;
}

function* antigravity(rows: Iterable<Row>): Records {
  for (const row of rows) {
    const step = row.step_payload;
    const meta = field(step, 5) ?? row.metadata;
    const time = field(meta, 1);
    const seconds = field(time, 1), nanos = field(time, 2);
    const timestamp = typeof seconds === 'number' ? seconds * 1000 + (typeof nanos === 'number' ? Math.floor(nanos / 1e6) : 0) : undefined;
    if (row.step_type === 14) {
      const user = field(step, 19);
      const content = stringField(user, 2) ?? stringField(field(user, 3), 1) ?? stringField(user, 1);
      if (content) yield { role: 'user', content, timestamp };
      continue;
    }
    if (row.status !== 3) continue;
    const tool = field(meta, 4);
    const id = stringField(tool, 1), name = stringField(tool, 2);
    if (!id || !name) continue;
    const args = object(json(stringField(tool, 3)));
    if (row.step_type === 8 && name === 'view_file' && args.StartLine == null && args.EndLine == null) {
      const file = field(step, 14);
      yield call(id, 'read', { path: args.AbsolutePath }, timestamp);
      yield result(id, stringField(file, 4) ?? stringField(file, 9), false, timestamp);
    } else if (row.step_type === 21 && name === 'run_command') {
      const command = field(step, 28);
      const exitCode = field(command, 6) ?? 0;
      yield call(id, 'bash', { command: args.CommandLine }, timestamp);
      yield { ...result(id, stringField(field(command, 21), 1) ?? stringField(command, 4), exitCode !== 0, timestamp), exitCode };
    } else if (row.step_type === 132) {
      yield call(id, name, args, timestamp);
      yield result(id, stringField(field(field(step, 140), 2), 1), false, timestamp);
    }
  }
}

export async function databaseSessions(
  agent: string, file: string, signal?: AbortSignal, warn?: RecordWarning, aliases?: ReadonlyMap<string, string>,
): Promise<Session[]> {
  signal?.throwIfAborted();
  const db = new Database(file, { readonly: true });
  const sessions: Session[] = [];
  async function parse(id: unknown, rows: Records, meta: Row = {}, nested = false) {
    signal?.throwIfAborted();
    let observed = false;
    function* records() {
      let started = false;
      for (const row of rows) {
        signal?.throwIfAborted();
        if (!row) { yield null; continue; }
        if (!started) {
          const header = row.type === 'session' ? row : undefined;
          yield { type: 'session', ...meta, ...header, id, timestamp: header?.timestamp ?? meta.timestamp ?? row.timestamp };
          started = true;
          if (header) continue;
        }
        if (row.role || row.message || row.type === 'tool' || row.type === 'custom_message' || row.notification) observed = true;
        yield row;
      }
    }
    const fallback = typeof id === 'string' && id ? id : digest(file).slice(0, 24);
    const session = await parseTranscript(agent, records(), fallback, nested, signal, aliases);
    if (session && (observed || session.loads.length)) sessions.push(session);
  }
  try {
    const store = new Store(db, signal);
    if (['opencode', 'kilo', 'micode', 'micode-desktop', 'zcode'].includes(agent)) {
      for (const v2 of [true, false]) {
        const table = v2 && store.columns('session_v2').has('id') ? 'session_v2' : 'session';
        const metadata = store.metadata(table, 'directory version time_created parent_id');
        const entries = v2 ? store.rows('session_message', 'session_id data type', 'id time_created', 'session_id time_created id') : openCodeRows(store);
        for (const { id, rows } of grouped(entries)) {
          const info = metadata?.get(id);
          const desktop = typeof info?.version === 'string' && /^desktop-/i.test(info.version.trim());
          if ((agent === 'micode' || agent === 'micode-desktop') && desktop !== (agent === 'micode-desktop')) continue;
          await parse(id, openCode(rows), { cwd: info?.directory, timestamp: info?.time_created }, !!info?.parent_id);
        }
      }
    } else if (agent === 'openclaw') {
      const info = store.metadata('session_windows', 'model created_at', 'session_id') ?? store.metadata('sessions', 'model created_at', 'session_id');
      for (const { id, rows } of grouped(store.rows('transcript_events', 'session_id', 'event_json event_zstd event_utf8_bytes created_at', 'session_id seq'))) {
        const window = info?.get(id);
        await parse(id, openClaw(rows), { model: window?.model, timestamp: window?.created_at });
      }
      for (const row of store.rows('session_transcript_archives', 'session_id encoding archive_blob', 'archive_sha256 created_at', 'session_id generation')) {
        const data = decodeRecord(row.archive_blob, row.encoding, warn, row.archive_sha256);
        if (data !== undefined) await parse(row.session_id, archive(data), { timestamp: row.created_at });
      }
    } else if (agent === 'zed') {
      for (const row of store.rows('threads', 'id data', 'data_type created_at updated_at folder_paths folder_paths_order parent_id')) {
        const data = decodeRecord(row.data, row.data_type ?? 'json', warn);
        if (data === undefined) continue;
        const thread = object(json(data, warn));
        if (thread.imported || !Array.isArray(thread.messages)) continue;
        const paths = typeof row.folder_paths === 'string' ? row.folder_paths.split('\n') : [];
        const index = typeof row.folder_paths_order === 'string' ? parseInt(row.folder_paths_order, 10) : 0;
        const timestamp = row.created_at ?? row.updated_at ?? thread.updated_at;
        await parse(row.id, zed(thread.messages), { cwd: paths[index] ?? paths[0], timestamp, model: object(thread.model).model },
          !!(thread.subagent_context || row.parent_id));
      }
    } else if (agent === 'synthetic') {
      // Early Octofriend stores had input_history only. Never treat it as a conversation.
      const nodes = store.columns('tree_nodes');
      if (!nodes.has('created_at') || !store.columns('trees').has('name') ||
        !store.columns('history_items').has('llm_ir_id') || !store.columns('llm_irs').has('json')) return [];
      const sql = `SELECT t.name AS session_id, n.id, n.parent_id, n.created_at, i.json
        FROM tree_nodes n JOIN trees t ON t.id=n.tree_id
        JOIN history_items h ON h.id=n.history_item_id JOIN llm_irs i ON i.id=h.llm_ir_id
        ORDER BY n.tree_id, n.id`;
      const trees = store.metadata('trees', 'cwd', 'name');
      for (const { id, rows } of grouped(db.query<Row, []>(sql).iterate())) {
        await parse(id, octofriend(rows), { cwd: trees?.get(id)?.cwd });
      }
    } else if (agent === 'kiro') {
      for (const row of store.rows('conversations_v2', 'conversation_id value', 'key')) {
        const data = object(json(row.value));
        await parse(row.conversation_id, kiro(data.history), { cwd: row.key, model: object(data.model_info).model_id });
      }
    } else if (agent === 'devin-desktop') {
      const info = object(json(store.metadata('meta', 'value', 'key')?.get('info')?.value));
      await parse(info.sessionId ?? info.session_id ?? info.id, devinDesktop(store.rows('messages', 'payload', 'kind', 'position')), {
        cwd: info.cwd ?? info.working_directory ?? info.workingDirectory, model: info.generation_model ?? info.model,
        timestamp: info.createdAt ?? info.created_at ?? info.updatedAt ?? info.updated_at,
      });
    } else if (agent === 'antigravity-cli' || agent === 'antigravity-extension') {
      const info = store.rows('trajectory_meta', 'cascade_id').next().value;
      await parse(info?.cascade_id, antigravity(store.rows('steps', 'step_type status step_payload', 'metadata', 'idx')));
    } else if (agent === 'bb' || agent === 'unsloth') {
      const events = agent === 'bb' ? store.rows('events', 'thread_id type data', 'created_at', 'thread_id sequence')
        : store.rows('chat_messages', 'thread_id role content_json', 'created_at', 'thread_id created_at rowid');
      const metadata = agent === 'bb' ? store.metadata('threads', 'parent_thread_id model_override created_at')
        : store.metadata('chat_threads', 'model_id created_at');
      for (const { id, rows } of grouped(events, 'thread_id')) {
        const thread = metadata?.get(id);
        await parse(id, agent === 'bb' ? bb(rows) : messageRows(agent, rows),
          { model: thread?.model_id ?? thread?.model_override, timestamp: thread?.created_at }, !!thread?.parent_thread_id);
      }
    } else {
      let entries;
      switch (agent) {
        case 'hermes': entries = store.rows('messages', 'session_id role content', 'timestamp tool_calls tool_call_id', 'session_id timestamp id'); break;
        case 'goose': entries = store.rows('messages', 'session_id role content_json', 'created_timestamp', 'session_id created_timestamp id'); break;
        case 'crush': entries = store.rows('messages', 'session_id role parts', 'created_at model', 'session_id created_at rowid'); break;
        case 'copilot': entries = store.rows('turns', 'session_id user_message', 'assistant_response timestamp', 'session_id turn_index'); break;
        case 'devin-cli': entries = store.rows('message_nodes', 'session_id chat_message', 'created_at', 'session_id row_id'); break;
        default: return [];
      }
      const metadata = store.metadata('sessions', 'cwd working_dir working_directory model model_config_json parent_session_id started_at created_at');
      for (const { id, rows } of grouped(entries)) {
        const info = metadata?.get(id);
        await parse(id, agent === 'hermes' ? hermes(rows) : messageRows(agent, rows), {
          cwd: info?.cwd ?? info?.working_dir ?? info?.working_directory,
          model: info?.model ?? object(json(info?.model_config_json)).model_name, timestamp: info?.started_at ?? info?.created_at,
        }, !!info?.parent_session_id);
      }
    }
    return sessions;
  } finally { db.close(); }
}
