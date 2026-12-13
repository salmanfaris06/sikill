import { projectKey, sourceKey, skillName } from './identity';
import type { Load, Session, Task, TaskMetrics } from './model';
import { checkKind, feedback, taskKind, testSummary, type Check } from './signals';
import { object as fields, omittedInstructions, partial, type RecordData as Fields } from './records';

function text(content: unknown): string {
  if (typeof content === 'string') return content;
  let result = '';
  if (Array.isArray(content)) {
    for (const block of content) {
      if (block?.type === 'text' && typeof block.text === 'string') {
        result += (result ? '\n' : '') + block.text;
      }
    }
  }
  return result;
}

function timestamp(raw: unknown): number | null {
  const ms = typeof raw === 'string' ? Date.parse(raw) : raw;
  return typeof ms === 'number' && ms >= 0 && ms <= 8.64e15 ? ms : null;
}

function sessionHeader(entry: Fields, nested: boolean): Session | string {
  if (typeof entry.id !== 'string' || !/^[a-zA-Z0-9][\w.-]{0,127}$/.test(entry.id)) return 'Missing or invalid session id.';
  if (typeof entry.cwd !== 'string' || !entry.cwd.trim() || /[\x00-\x1f]/.test(entry.cwd)) return 'Missing or invalid working directory (cwd).';
  return {
    id: entry.id, project: projectKey(entry.cwd), subagent: nested || entry.forkTrigger === 'task',
    tasks: [], loads: [], incomplete: false, durationMs: null, cost: null,
  };
}

function source(path: string): string {
  return /^(?:[a-z]:[\\/]|\/|\\\\).+[\\/]SKILL\.md$/i.test(path) && !/[\x00-\x1f]/.test(path)
    ? sourceKey(path) : '?';
}

type Target = { name: string | null; source: string; uri: boolean; partial: boolean };

function target(raw: unknown): Target | null {
  if (typeof raw !== 'string') return null;
  const path = raw.replace(/:raw$/, '').replace(/:(?:raw:)?(?:L?\d|-)\S*$/, '');
  const partial = path.length !== raw.length && raw !== `${path}:raw`;
  if (path.startsWith('skill://')) {
    const alias = path.slice(8).replace(/\/SKILL\.md$/i, '');
    // A named attachment is not an additional skill in the same namespace.
    if (/\/[^/]+\.[^/]+$/.test(alias) && !/\/SKILL\.md$/i.test(path)) return null;
    const name = skillName(alias);
    return name ? { name, source: '?', uri: true, partial } : null;
  }
  if (!/(?:^|[\\/])SKILL\.md$/i.test(path)) return null;
  const folder = /(?:^|[\\/])skills[\\/]([^\\/]+)[\\/]SKILL\.md$/i.exec(path)?.[1];
  return { name: skillName(folder), source: source(path), uri: false, partial };
}

function truncated(details: Fields): boolean {
  const limit = details.truncation;
  return details.truncated === true || limit === true || fields(limit).truncated === true
    || Boolean(fields(details.meta).truncation) || Boolean(details.summary);
}

function readSkill(request: Target, msg: Fields, aliases?: ReadonlyMap<string, string>): Omit<Load, 'at'> | null {
  const details = fields(msg.details);
  if (request.partial || msg.prunedAt != null || msg.collapsedStub || truncated(details)
    || details.isDirectory || details.displayReadTargets || msg.isError !== false) return null;
  const body = text(msg.content).trim();
  const badge = /^\[Skill file: ([^\r\n]+)\](?:\r?\n|$)/i.exec(body);
  const instructions = badge ? body.slice(badge[0].length).trim() : body;
  if (!instructions || omittedInstructions(instructions)) return null;

  let { name, source: key } = request;
  const metaSource = fields(details.meta).source;
  let origin = metaSource;
  if (metaSource != null && typeof metaSource !== 'string') {
    const { type, value } = fields(metaSource);
    if ((type !== 'internal' && type !== 'path') || typeof value !== 'string') return null;
    origin = value;
  }
  for (const raw of [origin, details.resolvedPath, badge?.[1]]) {
    if (raw == null) continue;
    const resolved = target(raw);
    if (!resolved || resolved.partial) return null;
    if (resolved.uri && request.uri && resolved.name !== request.name) return null;
    if (resolved.source !== '?') {
      if (key !== '?' && (aliases?.get(key) ?? key) !== (aliases?.get(resolved.source) ?? resolved.source)) return null;
      key = resolved.source;
    }
    if (resolved.uri || !name) name = resolved.name;
  }
  if (/^---\r?\n/.test(instructions)) {
    const end = instructions.indexOf('\n---', 3);
    if (end < 0 || !instructions.slice(end + 4).trim()) return null;
    if (!request.uri) {
      const declared = /^name:\s*["']?([^\s"']+)/m.exec(instructions.slice(0, end))?.[1];
      name = skillName(declared) ?? name;
    }
  }
  return name ? { name, source: key, via: 'read' } : null;
}

function prompt(entry: Fields, subagent: boolean): Omit<Load, 'at'> | null {
  const details = fields(entry.details);
  const name = skillName(details.name);
  const path = details.path;
  if (!name || typeof path !== 'string' || !path.trim() || details.lineCount === 0 || partial(entry) || truncated(details)) return null;
  const body = text(entry.content).trim();
  if (omittedInstructions(body)) return null;
  const rich = Array.isArray(details.bodyRichText) && details.bodyRichText.some(part => typeof part === 'string' && part.trim());
  if ((!body && !rich) || /^\/skill:\S+(?:\s|$)/.test(body) || body === `Skill: ${path}`) return null;
  const via = entry.attribution === 'user' ? 'command' : subagent && entry.display === false ? 'autoload' : 'unknown';
  return { name, source: source(path), via };
}

type MeasuredTask = Task & { metrics: TaskMetrics };

function activity(task: MeasuredTask, at: number | null): void {
  if (at === null || at < task.at) return;
  task.metrics.durationMs = Math.max(task.metrics.durationMs ?? 0, at - task.at);
}

function tokenCount(usage: Fields): number | null {
  const { totalTokens, input, output, cacheRead = 0, cacheWrite = 0 } = usage;
  if (typeof totalTokens === 'number' && Number.isSafeInteger(totalTokens) && totalTokens >= 0) return totalTokens;
  let total = 0;
  for (const value of [input, output, cacheRead, cacheWrite]) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return null;
    total += value;
  }
  return total;
}

function sum(previous: number | null, value: number | null): number | null {
  return previous === null || value === null ? null : previous + value;
}

function finishCheck(task: MeasuredTask, check: Check, retry: boolean, msg: Fields): void {
  const details = fields(msg.details);
  if (fields(details.async).state === 'running' || details.background || typeof msg.isError !== 'boolean') return;
  const failed = msg.isError || details.timedOut === true
    || (typeof details.exitCode === 'number' && details.exitCode !== 0);
  task.metrics.checks++;
  if (retry) {
    task.metrics.retries++;
    if (task.outcomes[check] && !failed) task.metrics.recoveries++;
  }
  task.outcomes[check] = failed;
  if (check !== 'testCommand') return;
  delete task.outcomes.tests;
  if (msg.prunedAt != null || msg.collapsedStub || truncated(details) || details.timedOut) return;
  const result = testSummary(text(msg.content));
  if (result !== undefined) task.outcomes.tests = result;
}

// Only retain ancestry and facts needed to match a result. No tool arguments or bodies.
type Step = { parent: Step | null };
type Pending = { step: Step } & (
  | { tool: 'read' | 'skill'; target: Target; task: MeasuredTask | null }
  | { tool: 'bash'; check: Check; task: MeasuredTask; skillCount: number; retry: boolean }
  | { tool: 'activity'; name: string; task: MeasuredTask }
);

function descendsFrom(step: Step, ancestor: Step): boolean {
  for (let node = step.parent; node; node = node.parent) if (node === ancestor) return true;
  return false;
}

export async function parseSession(lines: AsyncIterable<string | Fields>, nested: boolean,
  rejectHeader?: (reason: string) => void, aliases?: ReadonlyMap<string, string>): Promise<Session | null> {
  let session: Session | null = null;
  let start: number | null = null;
  let copiedThrough: string | null = null;
  let copiedPrefix = false;
  const entries = new Map<string, Step | null>();
  const pending = new Map<string, Pending>();
  let tip: Step | null = null;
  let task: MeasuredTask | null = null;
  let fallback: { id: string; tokens: number | null; cost: number | null } | null = null;
  const taskSkills = new Set<string>();
  let answered = false;
  let damaged = false;

  for await (const line of lines) {
    if (typeof line === 'string' && !line.trim()) continue;
    let entry: Fields;
    try {
      entry = typeof line === 'string' ? fields(JSON.parse(line)) : line;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      damaged = true;
      continue;
    }
    if (entry.type === 'title') continue;
    if (entry.type === 'session') {
      if (session) { rejectHeader?.('More than one session header.'); return null; }
      const header = sessionHeader(entry, nested);
      if (typeof header === 'string') { rejectHeader?.(header); return null; }
      session = header;
      start = timestamp(entry.timestamp);
      copiedThrough = typeof entry.forkedAt === 'string' ? entry.forkedAt : null;
      copiedPrefix = entry.forkedAt === undefined && Boolean(entry.parentSession || entry.branchOf || entry.forkTrigger);
      continue;
    }
    if (!session || typeof entry.type !== 'string') {
      damaged = true;
      continue;
    }
    const id = typeof entry.id === 'string' ? entry.id : null;
    if (id && entries.has(id)) continue;
    const msg = fields(entry.message);
    const at = timestamp(entry.timestamp) ?? timestamp(msg.timestamp);
    if (copiedThrough !== null || (copiedPrefix && at !== null && start !== null && at < start)) {
      if (id) entries.set(id, null);
      if (id === copiedThrough) copiedThrough = null;
      continue;
    }
    copiedPrefix = false;
    if (at !== null && start !== null && at >= start) session.durationMs = Math.max(session.durationMs ?? 0, at - start);
    const parentId = entry.parentId;
    const parent: Step | null | undefined = parentId === null ? null : typeof parentId === 'string' ? entries.get(parentId) : tip;
    if (parent === undefined) damaged = true;
    if (entry.type === 'model_usage' || (entry.type === 'message' && msg.role === 'assistant')) {
      const usage = fields(entry.type === 'model_usage' ? entry.usage : msg.usage);
      const total = fields(usage.cost).total;
      const cost = typeof total === 'number' && Number.isFinite(total) && total >= 0 ? total : null;
      if (cost !== null) session.cost = (session.cost ?? 0) + cost;
      if (task && !entry.excludeFromContext && parent === tip) {
        const metrics = task.metrics;
        if (entry.type === 'message') {
          // One missing reply makes that total unknown, even if later replies have usage.
          const previousTokens = answered ? metrics.tokens : 0;
          const previousCost = answered ? metrics.cost : 0;
          const tokens = tokenCount(usage);
          metrics.tokens = sum(previousTokens, tokens);
          metrics.cost = sum(previousCost, cost);
          fallback = id && (tokens === null || cost === null) ? { id, tokens: previousTokens, cost: previousCost } : null;
        } else if (fallback && parentId === fallback.id) {
          // Only a direct child of this reply can supply missing fields. Never add both sources.
          metrics.tokens ??= sum(fallback.tokens, tokenCount(usage));
          metrics.cost ??= sum(fallback.cost, cost);
          fallback = null;
        }
      }
    }
    const isPrompt = entry.type === 'custom_message' && entry.customType === 'skill-prompt';
    if (entry.excludeFromContext || (!isPrompt && entry.type !== 'message')) {
      if (id) entries.set(id, parent ?? null);
      continue;
    }
    if (!id || parentId === undefined || at === null) damaged = true;
    if (parent !== tip) {
      // A fork inside one file has no unambiguous final task outcome.
      damaged = true;
      task = null;
    }
    const step: Step = { parent: parent ?? null };
    tip = step;
    if (id) entries.set(id, step);

    let load: Omit<Load, 'at'> | null = null;
    let lateLoad = false;
    let request: string | null = null;
    if (isPrompt) {
      load = prompt(entry, session.subagent);
      if (!load) damaged = true;
      if (load?.via === 'command') {
        const details = fields(entry.details);
        const args = details.args ?? details.prompt;
        request = typeof args === 'string' ? args.replace(/\/skill:\S+/g, '') : '';
      }
    } else if (msg.role === 'user') {
      if (msg.synthetic || msg.parentIrc || (msg.attribution != null && msg.attribution !== 'user')) continue;
      request = text(msg.content).replace(/\/skill:\S+/g, '');
    } else if (msg.role === 'assistant' || msg.role === 'toolCalls') {
      // Standalone tool parts belong to an existing reply, not a second model generation.
      if (task && msg.role === 'assistant') {
        activity(task, at);
        const model = typeof msg.model === 'string' && !/^(?:[a-z]:\/|file:)|:\/\//i.test(msg.model)
          && /^[\w][\w./:@+~-]{0,159}$/.test(msg.model) ? msg.model : null;
        task.model = !answered || task.model === model ? model : null;
        answered = true;
      }
      if (!Array.isArray(msg.content)) continue;
      for (const block of msg.content) {
        if (block?.type !== 'toolCall' || typeof block.id !== 'string' || !block.id) continue;
        const args = fields(block.arguments);
        const previous = pending.get(block.id);
        if (previous && previous.tool !== 'activity') {
          pending.delete(block.id);
          damaged = true;
          continue;
        }
        if (task && typeof block.name === 'string') task.metrics.toolCalls++;
        if (block.name === 'read' || block.name === 'skill') {
          const file = block.name === 'read' ? target(args.path)
            : skillName(args.name) ? target(`skill://${args.name}`) : null;
          if (file) {
            if (args.offset != null || args.limit != null) file.partial = true;
            pending.set(block.id, { step, tool: block.name, target: file, task });
            continue;
          }
        } else if (task && block.name === 'bash' && !args.name) {
          const check = checkKind(args.command);
          if (check) {
            // Parallel calls made before a failure are not retries.
            pending.set(block.id, { step, tool: 'bash', task, check, skillCount: taskSkills.size, retry: task.outcomes[check] === true });
            continue;
          }
        }
        if (task && typeof block.name === 'string') pending.set(block.id, { step, tool: 'activity', name: block.name, task });
      }
    } else if (msg.role === 'toolResult' && typeof msg.toolCallId === 'string') {
      const call = pending.get(msg.toolCallId);
      if (!call || (call.tool === 'activity' ? call.name : call.tool) !== msg.toolName || !descendsFrom(step, call.step)) continue;
      pending.delete(msg.toolCallId);
      if (call.task) activity(call.task, at);
      if (call.tool === 'activity') continue;
      if (call.tool !== 'bash') {
        if (msg.isError === true || fields(msg.details).isDirectory) continue;
        load = readSkill(call.target, msg, aliases);
        if (load && call.tool === 'skill') load.via = 'unknown';
        if (!load) damaged = true;
        else if (call.task !== task) {
          damaged = true;
          lateLoad = true;
        }
      } else if (task === call.task && taskSkills.size === call.skillCount) {
        finishCheck(task, call.check, call.retry, msg);
      }
    } else if (typeof msg.role !== 'string') {
      damaged = true;
    }

    if (request !== null && at !== null) {
      const correction = !session.subagent && answered ? feedback(request) : undefined;
      if (task && correction !== undefined) {
        if (task.outcomes.correction !== true) task.outcomes.correction = correction;
      } else {
        taskSkills.clear();
        fallback = null;
        task = {
          at, kind: taskKind(request), model: null, firstLoad: null, loadCount: 0, outcomes: {},
          metrics: { tokens: null, cost: null, durationMs: null, toolCalls: 0, checks: 0, retries: 0, recoveries: 0 },
        };
        session.tasks.push(task);
        answered = false;
      }
    }
    if (load && at !== null) {
      load.source = aliases?.get(load.source) ?? load.source;
      if (task && !lateLoad) {
        task.firstLoad ??= session.loads.length;
        task.loadCount++;
        const key = `${load.name}:${load.source}`;
        // Evidence collected before a new companion was loaded cannot describe the final set.
        if (!taskSkills.has(key)) {
          taskSkills.add(key);
          task.outcomes = {};
          task.metrics.checks = task.metrics.retries = task.metrics.recoveries = 0;
        }
      }
      session.loads.push({ ...load, at });
    }
  }
  if (!session) { rejectHeader?.('No readable session header.'); return null; }
  // Unmatched ordinary tools never affected the evidence for loads or checks.
  for (const call of pending.values()) {
    if (call.tool !== 'activity') {
      damaged = true;
      break;
    }
  }
  session.incomplete = damaged || copiedThrough !== null;
  return session;
}
