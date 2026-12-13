import { digest, projectKey, skillName } from './identity';
import type { Session } from './model';
import { parseSession } from './parse';
import { expandRecord, standaloneToolCall } from './formats';
import { failed, object, omittedInstructions, partial, type RecordData } from './records';

const empty: RecordData = {};

function args(value: unknown) {
  if (typeof value !== 'string') return object(value);
  try { return object(JSON.parse(value)); }
  catch (error) { if (error instanceof SyntaxError) return empty; throw error; }
}

function content(value: unknown, toolOutput = false): string {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return '';
  return value.map(part => {
    const block = object(part);
    if (!toolOutput) return block.type !== 'tool_result' && typeof block.text === 'string' ? block.text : '';
    const response = object(object(block.functionResponse).response);
    const text = block.text ?? response.output ?? response.content;
    return typeof text === 'string' ? text : '';
  }).filter(Boolean).join('\n');
}

function time(value: unknown) {
  if (typeof value === 'string' && /^\d{10,13}$/.test(value)) value = Number(value);
  return typeof value === 'number' && value >= 1e9 && value < 1e11 ? value * 1000 : value;
}

// Reserve a single leading @ for generated IDs without changing ordinary Pi IDs.
function sourceId(id: unknown) {
  return typeof id === 'string' && id.startsWith('@') ? `@${id}` : id;
}

function safeId(id: unknown, fallback: string) {
  const value = typeof id === 'string' && id ? id : fallback;
  return /^[a-zA-Z0-9][\w.-]{0,127}$/.test(value) ? value : digest(value).slice(0, 24);
}

// Only a single, complete file read qualifies. Never interpret shell expressions or run a command.
function shellRead(command: unknown) {
  if (typeof command !== 'string') return;
  const match = /^(?:cat(?: --)?|Get-Content(?: -Raw)?(?: -LiteralPath)?)\s+(?:"([^"$`\r\n]+)"|'([^'\r\n]+)'|([^\s;&|<>`$*?]+))\s*$/i.exec(command);
  return match && (match[1] ?? match[2] ?? match[3]);
}

function tool(raw: RecordData, id: string) {
  const fn = raw.function ? object(raw.function) : raw;
  const input = args(fn.arguments ?? fn.input ?? fn.args);
  const name = typeof fn.name === 'string' ? fn.name.toLowerCase() : '';
  const block = { type: 'toolCall', id, name, arguments: input };
  if (['read', 'read_file', 'readfile', 'view', 'read_text_file', 'fs_read'].includes(name)) {
    const path = input.path ?? input.file_path ?? input.filePath ?? input.absolute_path;
    const offset = input.offset ?? input.start_line ?? input.end_line ?? input.range ?? input.view_range
      ?? input.read_range ?? input.line_offset ?? input.n_lines ?? input.viewRange;
    return { ...block, name: 'read', arguments: { path, offset, limit: input.limit } };
  }
  if (['skill', 'skills', 'load_skill', 'activate_skill', 'useskill', 'use_skill', 'skill_view', 'read_skill'].includes(name)
    && (input.command == null || input.command === 'invoke')) {
    return { ...block, name: 'skill', arguments: { name: input.skill ?? input.name ?? input.skill_name } };
  }
  if (['bash', 'exec_command', 'shell', 'run_shell_command', 'shell_command'].includes(name)) {
    const command = input.command ?? input.cmd;
    const path = shellRead(command);
    if (path) return { ...block, name: 'read', arguments: { path } };
    return { ...block, name: 'bash', arguments: { ...input, command } };
  }
  return name === 'skill' ? { ...block, name: 'other' } : block;
}

function usage(msg: RecordData) {
  const u = object(msg.usage ?? msg.tokens);
  return {
    totalTokens: u.totalTokens ?? u.total_tokens ?? u.total,
    input: u.input ?? u.inputTokens ?? u.input_tokens ?? u.prompt_tokens,
    output: u.output ?? u.outputTokens ?? u.output_tokens ?? u.completion_tokens,
    cacheRead: u.cacheRead ?? u.cacheReadTokens ?? u.cache_read_input_tokens ?? object(u.cache).read,
    cacheWrite: u.cacheWrite ?? u.cacheWriteTokens ?? u.cache_creation_input_tokens ?? object(u.cache).write,
    cost: { total: object(u.cost).total ?? msg.cost ?? u.costUsd ?? u.cost },
  };
}

function skillPrompt(name: unknown, path: unknown, body: unknown, request?: string) {
  return {
    type: 'custom_message', customType: 'skill-prompt', content: body,
    attribution: request === undefined ? undefined : 'user', details: { name, path: path ?? '?', args: request }
  };
}

function injected(text: string) {
  const pi = /^<skill name="([^"]+)" location="([^"]+)">\s*([\s\S]+?)\s*<\/skill>\s*([\s\S]*)$/.exec(text);
  if (pi) return skillPrompt(pi[1], pi[2], pi[3], pi[4]);
  const codex = /^<skill>\s*<name>([^<]+)<\/name>\s*<path>([^<]+)<\/path>\s*([\s\S]+?)\s*<\/skill>$/.exec(text);
  if (codex) return skillPrompt(codex[1], codex[2], codex[3]);
}

type Records = AsyncIterable<unknown> | Iterable<unknown>;

// Kimi streams argument fragments without an id immediately after their ToolCall.
async function* kimiCalls(records: Records, signal?: AbortSignal) {
  let current: RecordData | undefined;
  let fragments = '';
  function assembled(row: RecordData) {
    if (!fragments) return row;
    const message = object(row.message);
    const payload = object(message.payload);
    const fn = object(payload.function);
    return {
      ...row, message: {
        ...message, payload: {
          ...payload, function: {
            ...fn, arguments: (typeof fn.arguments === 'string' ? fn.arguments : '') + fragments,
          }
        }
      }
    };
  }
  for await (const record of records) {
    signal?.throwIfAborted();
    const row = object(record);
    const message = object(row.message);
    const part = object(message.payload).arguments_part;
    if (current && message.type === 'ToolCallPart' && typeof part === 'string') {
      fragments += part;
      continue;
    }
    if (current) yield assembled(current);
    fragments = '';
    current = message.type === 'ToolCall' ? row : undefined;
    if (!current) yield record;
  }
  if (current) yield assembled(current);
}

// Native adapters emit only structured messages. The same branch, result and task rules as OMP
// then apply, without serializing messages or retaining the transcript in the cache.
export async function parseTranscript(agent: string, records: Records, fallbackId: string, nested: boolean,
  signal?: AbortSignal, aliases?: ReadonlyMap<string, string>): Promise<Session | null> {
  let sessionId: unknown, cwd: unknown, model: unknown, start: unknown;
  let recognized = false, damaged = false, free = false, sakana = false, synthetic = false, openclaw = false;
  let seq = 0;
  let tip: string | null = null;
  const pending = new Map<string, string>();
  const seen = new Set<string>();
  const branches = new Map<string, string | null>();
  function entry(data: RecordData, timestamp: unknown) {
    const id = `@${++seq}`;
    const event = { id, parentId: tip, timestamp, ...data };
    tip = event.id;
    return event;
  }
  function call(raw: RecordData, id: string) {
    const block = tool(raw, id);
    if (id) pending.set(id, block.name);
    return block;
  }
  function result(id: unknown, raw: RecordData, output: unknown, at: unknown, success?: boolean) {
    if (typeof id !== 'string') return;
    const name = pending.get(id);
    if (!name) return;
    // Only parseSession can consume the call: a sibling branch may return the same ID first.
    let body = content(output, true);
    const structured = raw.type === 'function_call_output' && body.startsWith('{') ? args(body) : empty;
    const code = raw.exitCode ?? raw.exit_code ?? object(raw.details).exitCode ?? object(structured.metadata).exit_code;
    if (typeof structured.output === 'string' && typeof code === 'number') body = structured.output;
    const exit = /(?:^|\n)Process exited with code (-?\d+)\s*\n(?:[^\n]*\n)*?Output:\s*\n?/i.exec(body);
    if (exit) body = body.slice(exit.index + exit[0].length);
    const error = failed(raw) || success === false || (typeof code === 'number' && code !== 0) || (exit && exit[1] !== '0');
    const ok = raw.is_error === false || raw.isError === false || raw.failed === false || raw.success === true
      || success === true || raw.status === 'completed' || raw.status === 'success' || code === 0 || !!exit;
    const rejected = /^(?:Launching skill:|Skill (?:not found|failed)|Error:|<tool_use_error>)/i.test(body.trim());
    const details = {
      ...object(raw.details), exitCode: code,
      truncated: partial(raw) || partial(structured),
      timedOut: raw.timedOut ?? object(raw.details).timedOut,
    };
    return entry({
      type: 'message', message: {
        role: 'toolResult', toolCallId: id, toolName: name,
        isError: error || (rejected && name !== 'bash') ? true : ok ? false : undefined,
        content: body, details, prunedAt: raw.prunedAt, collapsedStub: raw.collapsedStub,
      },
    }, at);
  }
  async function* entries() {
    let started = false;
    let forkedAt: string | undefined;
    for await (const value of agent === 'kimi' ? kimiCalls(records, signal) : records) {
      signal?.throwIfAborted();
      if (value === null) { damaged = true; continue; }
      const original = object(value);
      const boundary = forkedAt !== undefined && (original.id === forkedAt || original.uuid === forkedAt);
      if (!original.excludeFromContext && (agent === 'codebuff' || agent === 'freebuff')) {
        const state = object(object(object(original.metadata).runState).sessionState);
        const type = object(state.mainAgentState).agentType;
        if (typeof type === 'string' && type.split('-').includes('free')) free = true;
      }
      if (typeof original.uuid === 'string' && original.parentUuid !== undefined) {
        if (branches.has(original.uuid)) continue;
        const parent = original.parentUuid;
        tip = typeof parent === 'string' ? (branches.has(parent) ? branches.get(parent)! : '@missing') : null;
        if (tip === '@missing') damaged = true;
      }
      const rows = original.excludeFromContext ? [original] : expandRecord(agent, original);
      for (const row of rows) {
        if (row === null) { damaged = true; continue; }
        if (row.type === 'title') continue;
        const meta = row.type === 'session_meta' ? object(row.payload) : row;
        const header = row.type === 'session_meta' || row.type === 'session' || row.type === 'init' || row.type === 'session_start';
        const payload = row.type === 'response_item' || row.type === 'turn_context' ? object(row.payload) : row;
        const msg = typeof payload.message === 'object' && payload.message ? object(payload.message) : payload;
        const at = time(row.timestamp ?? msg.timestamp ?? row.ts ?? row.createdAt ?? object(row.time).created ?? object(msg.time).created);
        if (header || !row.excludeFromContext) {
          sessionId ??= meta.sessionId ?? meta.session_id ?? meta.sessionID ?? (header ? meta.id : undefined);
          cwd ??= meta.cwd ?? payload.cwd ?? object(msg.path).cwd ?? object(msg.path).root ?? meta.workspace_root;
          if (row.isSidechain || meta.forkTrigger === 'task' || object(meta.source).subagent) nested = true;
          if (typeof row.agentId === 'string' && row.isSidechain) sessionId = row.agentId;
          if (header || row.type === 'turn_context' || row.type === 'model_change') model = payload.model ?? meta.model ?? model;
          const rawProvider = meta.model_provider ?? msg.providerID ?? msg.provider ?? meta.provider_key;
          const provider = typeof rawProvider === 'string' ? rawProvider.trim().toLowerCase() : '';
          if (provider === 'sakana') sakana = true;
          if (meta.originator === 'openclaw') openclaw = true;
          if (['synthetic', 'glhf', 'octofriend'].includes(provider) || (typeof msg.model === 'string' && msg.model.startsWith('hf:'))) synthetic = true;
        }
        if (header) {
          // A second session cannot inherit pending calls, tasks or branch ancestry.
          if (started && recognized) { yield { type: 'session' }; return; }
          if (started) continue;
          start = time(meta.timestamp ?? meta.startTime ?? at);
          recognized = true;
          if (typeof meta.forkedAt === 'string') forkedAt = meta.forkedAt;
          yield { ...meta, type: 'session', id: safeId(sessionId, fallbackId), cwd: '?', timestamp: start, forkedAt: sourceId(meta.forkedAt) };
          started = true;
          continue;
        }
        if (!started) {
          yield { type: 'session', id: safeId(sessionId, fallbackId), cwd: '?', timestamp: at };
          started = true;
        }
        // Pi-family records already have a branch graph. Do not flatten forks or replay inherited entries.
        if ((row.parentId !== undefined && typeof row.id === 'string' && typeof row.type === 'string'
          && (row.type === 'message' && row.message || ['model_change', 'thinking_level_change', 'custom', 'compaction',
            'branch_summary', 'session_info', 'label'].includes(row.type))) || row.type === 'custom_message' || row.type === 'model_usage') {
          if ((agent === 'muse' || agent === 'dsh') && msg.role === 'toolCalls') continue;
          recognized = true;
          const branch = { ...row, id: sourceId(row.id), parentId: sourceId(row.parentId), timestamp: at };
          const prompt = msg.role === 'user' ? injected(content(msg.content)) : undefined;
          if (prompt) yield { ...branch, ...prompt };
          else if (agent === 'commandcode' && msg.role === 'assistant') {
            yield { ...branch, message: { ...msg, model: row.model ?? msg.model ?? model, usage: usage(row) } };
          } else yield branch;
          if (typeof branch.id === 'string') tip = branch.id;
          continue;
        }
        if (row.excludeFromContext) continue;
        const key = row.uuid ?? row.id;
        if (typeof key === 'string') {
          if (seen.has(key)) continue;
          seen.add(key);
        }
        if (row.role === standaloneToolCall) {
          if (typeof row.call_id !== 'string' || !row.call_id) continue;
          recognized = true;
          yield entry({ type: 'message', message: { role: 'toolCalls', content: [call(row, row.call_id)] } }, at);
          continue;
        }
        const kind = payload.type;
        if (kind === 'skill_loaded' && !failed(payload) && !partial(payload) && !payload.prunedAt
          && !(typeof payload.content === 'string' && omittedInstructions(payload.content))
          && (payload.status == null || payload.status === 'completed' || payload.status === 'success') && skillName(payload.name)) {
          recognized = true;
          yield entry(skillPrompt(payload.name, payload.path, payload.content), at);
          continue;
        }
        if (kind === 'tool' && payload.state) {
          const state = object(payload.state);
          if (state.status !== 'completed' && state.status !== 'error') continue;
          recognized = true;
          const id = String(payload.callID ?? payload.id ?? `call-${seq}`);
          const clock = object(state.time);
          yield entry({
            type: 'message', message: {
              role: 'toolCalls', content: [call({ name: payload.tool, input: state.input }, id)]
            }
          }, time(clock.start ?? clock.end ?? at));
          const done = result(id, state, state.output, time(clock.end ?? at), state.status === 'completed');
          if (done) yield done;
          continue;
        }
        if (kind === 'function_call_output' || kind === 'tool_result' || msg.role === 'tool' || msg.role === 'toolResult') {
          const done = result(msg.tool_call_id ?? msg.toolCallId ?? msg.call_id ?? msg.tool_id ?? msg.tool_use_id, msg, msg.output ?? msg.content, at);
          if (done) yield done;
          continue;
        }
        const role = msg.role ?? payload.role
          ?? (kind === 'gemini' || kind === 'function_call' || kind === 'tool_use' || kind === 'llm_response' ? 'assistant' : kind);
        if (role !== 'assistant' && role !== 'user') continue;
        recognized = true;
        const blocks = Array.isArray(msg.content) ? msg.content : [];
        if (role === 'user') {
          for (const block of blocks) {
            if (block?.type !== 'tool_result') continue;
            const done = result(block.tool_use_id, block, block.content, at, block.is_error !== true);
            if (done) yield done;
          }
          if (msg.synthetic || msg.parentIrc) continue;
          const body = content(msg.content).trim();
          if (!body) continue;
          if (row.isMeta) {
            const skill = /^Base directory for this skill: ([^\r\n]+)\r?\n+([\s\S]+)$/.exec(body);
            if (skill) {
              const dir = skill[1].trim().replace(/[\\/]$/, '');
              yield entry(skillPrompt(dir.split(/[\\/]/).at(-1), `${dir}/SKILL.md`, skill[2]), at);
            }
            continue;
          }
          const injection = row.type === 'response_item' && msg.role === 'user' ? injected(body) : undefined;
          yield entry(injection ?? { type: 'message', message: { role, content: body } }, at);
          continue;
        }
        const calls = [];
        const tools = msg.tool_calls ?? msg.toolCalls;
        const list = kind === 'function_call' || kind === 'tool_use' ? [payload] : Array.isArray(tools) ? tools : blocks;
        for (const block of list) {
          if (!block || (list === blocks && block.type !== 'tool_use' && block.type !== 'toolCall')) continue;
          const id = block.call_id ?? block.id ?? block.tool_id;
          if (typeof id === 'string') calls.push(call(block, id));
        }
        yield entry({
          type: 'message', message: {
            role, model: msg.model ?? msg.modelID ?? row.model ?? object(row.providerData).model ?? model,
            usage: usage(row.usage ? row : msg), content: calls,
          }
        }, at);
        if (Array.isArray(tools)) for (const block of tools) {
          if (block?.result == null) continue;
          const done = result(block.id, block, block.result, time(block.timestamp ?? at), block.status === 'success' || block.status === 'completed');
          if (done) yield done;
        }
      }
      // One ordinary message can expand to several entries. End the copied prefix after all of them.
      if (boundary) {
        const id = sourceId(forkedAt);
        if (tip !== id) yield entry({ type: 'custom', id }, undefined);
        forkedAt = undefined;
      }
      if (typeof original.uuid === 'string') branches.set(original.uuid, tip);
    }
  }
  const session = await parseSession(entries(), nested, undefined, aliases);
  if (!session || !recognized) return null;
  session.id = safeId(sessionId, fallbackId);
  session.project = typeof cwd === 'string' && /^(?:[a-z]:[\\/]|\/|\\\\)/i.test(cwd) && !/[\x00-\x1f]/.test(cwd) ? projectKey(cwd) : '?';
  session.incomplete ||= damaged;
  session.subagent ||= nested;
  if (agent === 'freebuff' || agent === 'codebuff') session.agent = free ? 'freebuff' : 'codebuff';
  else if (agent === 'codex' && openclaw) session.agent = 'openclaw';
  else if (agent === 'codex' && sakana) session.agent = 'sakana';
  else if (synthetic) session.agent = 'synthetic';
  return session;
}
