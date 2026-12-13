import { expect, test } from 'bun:test';
import { sourceKey } from '../src/identity';
import type { RecordData } from '../src/records';
import { parseTranscript } from '../src/transcript';

const at = Date.UTC(2026, 0, 1);
const path = '/work/.agents/skills/audit/SKILL.md';
const body = 'Check all changed files.';
const prompt = { role: 'user', content: 'Review this change', timestamp: at };
const read = { name: 'audit', source: sourceKey(path), via: 'read', at } as const;

function parse(agent: string, ...records: RecordData[]) {
  return parseTranscript(agent, records, 'fixture', false);
}

test('MiniMax completion identifies a session without treating usage as skill evidence', async () => {
  const session = await parse('mcode', {
    type: 'exec.completed', sessionId: 'local', timestamp: at, result: { usage: { totalTokens: 20 }, model: 'm' },
  });
  expect(session).toMatchObject({ id: 'local', loads: [], tasks: [] });
});

test('Copilot counts the injected skill once, not its invocation acknowledgement or a slash command', async () => {
  const session = await parse('copilot',
    { type: 'session.start', data: { sessionId: 'session-1', context: { cwd: '/work' } }, timestamp: at },
    { type: 'user.message', data: { content: '/audit' }, timestamp: at },
    { type: 'tool.execution_start', data: { toolCallId: 's', toolName: 'skill', arguments: { skill: 'audit' } }, timestamp: at },
    { type: 'skill.invoked', data: { name: 'audit', path, content: body }, timestamp: at + 1 },
    { type: 'tool.execution_complete', data: { toolCallId: 's', success: true, result: { content: 'Skill invoked' } }, timestamp: at + 2 },
    { type: 'skill.invoked', data: { name: 'missing', path, content: '' }, timestamp: at },
    { type: 'skill.invoked', data: { name: 'partial', content: 'part', truncated: true }, timestamp: at },
    { type: 'skill.invoked', data: { name: 'excluded', content: body }, excludeFromContext: true, timestamp: at },
    { type: 'tool.execution_start', data: { toolCallId: 'r', toolName: 'view', arguments: { path } }, timestamp: at },
    { type: 'tool.execution_complete', data: { toolCallId: 'r', success: true, result: { content: body } }, timestamp: at + 3 },
  );
  expect(session?.id).toBe('session-1');
  expect(session?.loads).toEqual([{ ...read, via: 'unknown', at: at + 1 }, { ...read, at: at + 3 }]);
  expect(session?.tasks[0]?.loadCount).toBe(2);
  expect(JSON.stringify(session)).not.toContain(body);
});

test('Kimi CLI pairs fragmented arguments with the correct complete wire result', async () => {
  const wire = (type: string, payload: RecordData) => ({ timestamp: at / 1000, message: { type, payload } });
  const tool = (id: string, args = JSON.stringify({ path })) => wire('ToolCall', { id, type: 'function', function: { name: 'ReadFile', arguments: args } });
  const result = (id: string, message: string, is_error = false) => wire('ToolResult', {
    tool_call_id: id, return_value: { is_error, output: body, message },
  });
  const session = await parse('kimi', wire('TurnBegin', { user_input: prompt.content }),
    tool('failed'), tool('partial'), tool('complete', '{"path":'), wire('ToolCallPart', { arguments_part: `"${path}"}` }),
    result('complete', '1 lines read from file starting from line 1. Total lines in file: 1.'),
    result('failed', 'Permission denied', true), result('partial', '1 lines read from file starting from line 1. Total lines in file: 5.'),
  );
  expect(session?.loads).toEqual([read]);
  expect(session?.tasks[0]?.loadCount).toBe(1);
});

test('Kimi Code reads loop events, not tool registrations', async () => {
  const session = await parse('kimi',
    { type: 'tools.set_active_tools', names: ['Read', 'Skill'], time: at },
    { type: 'context.append_loop_event', event: { type: 'tool.call', name: 'Read', args: { path }, toolCallId: 't' }, time: at },
    { type: 'context.append_loop_event', event: { type: 'tool.result', toolCallId: 't', result: { output: body } }, time: at },
  );
  expect(session?.loads).toEqual([read]);
});

test('Grok ACP uses the complete file payload, not partial updates or a tool title', async () => {
  const event = (update: RecordData) => ({ method: 'session/update', params: { sessionId: 'g', _meta: { agentTimestampMs: at }, update } });
  const start = { sessionUpdate: 'tool_call', toolCallId: 'a', _meta: { 'x.ai/tool': { name: 'read_file', input: { path } } } };
  const session = await parse('grok', event(start),
    event({ ...start, sessionUpdate: 'tool_call_update', status: 'in_progress' }),
    event({ sessionUpdate: 'tool_call_update', toolCallId: 'a', status: 'completed', rawOutput: { type: 'ReadFile', FileContent: { raw_output: body } } }),
    event({ sessionUpdate: 'tool_call', title: `Read ${path}`, toolCallId: 'b' }),
    event({ sessionUpdate: 'tool_call_update', toolCallId: 'b', status: 'completed', rawOutput: body }),
  );
  expect(session?.loads).toEqual([read]);
});

test('Devin ACP counts only completed calls with actual content', async () => {
  const start = (id: string) => ({
    timestamp: at, notification: {
      sessionUpdate: 'tool_call', toolCallId: id, _meta: { 'cognition.ai/inferenceToolName': 'skill' }, rawInput: { command: 'invoke', skill: 'audit' },
    }
  });
  const done = (id: string, status: string, text: string) => ({
    timestamp: at, notification: {
      sessionUpdate: 'tool_call_update', status, toolCallId: id, content: [{ type: 'content', content: { type: 'text', text } }],
    }
  });
  const session = await parse('devin-desktop', start('a'), start('b'), start('c'),
    done('b', 'failed', body), done('a', 'completed', ''), done('c', 'completed', body),
    {
      timestamp: at, notification: {
        sessionUpdate: 'tool_call', toolCallId: 'd',
        _meta: { 'cognition.ai/inferenceToolName': 'skill' }, rawInput: { command: 'list', skill: 'audit' }
      }
    },
    done('d', 'completed', body));
  expect(session?.loads).toEqual([{ name: 'audit', source: '?', via: 'unknown', at }]);
});

test('Devin CLI preserves the node timestamp and matches direct tool calls', async () => {
  const node = (message: RecordData) => ({ kind: 'node', at: at / 1000, node: { message } });
  const session = await parse('devin-cli',
    node({ role: 'assistant', tool_calls: [{ id: 'a', name: 'read', arguments: { path } }] }),
    node({ role: 'tool', tool_call_id: 'a', content: body, isError: false }),
  );
  expect(session?.loads).toEqual([read]);
});

test('DSH ignores catalogs and deduplicates tool calls mirrored in assistant messages', async () => {
  const user = (kind: string, text: string) => ({
    type: 'user/message', time: at, data: {
      role: 'user', source: { kind, name: 'audit', form: 'instructions' }, content: [{ type: 'text', text }],
    }
  });
  const tool = { name: 'read', arguments: JSON.stringify({ path }) };
  const session = await parse('dsh', user('user', '/audit'), user('skill-catalog', body),
    user('skill-invocation', `<skill_content name="audit"><skill_instructions>${body}</skill_instructions></skill_content>`),
    user('skill-invocation', '<skill_content name="audit"><skill_instructions>partial'),
    { type: 'assistant/message', time: at, data: {
      usage: { total_tokens: 32, cost: 0.125 },
      message: { role: 'assistant', source: { model: 'm' }, content: [{ type: 'tool-call', id: 'a', ...tool }] },
    } },
    { type: 'tool/call', time: at, data: { callId: 'a', ...tool } },
    { type: 'tool/result', time: at, data: { message: { role: 'tool', toolCallId: 'a', content: [{ type: 'text', text: body }] } } },
  );
  expect(session?.loads).toEqual([{ name: 'audit', source: '?', via: 'unknown', at }, read]);
  expect(session?.tasks[0]).toMatchObject({ model: 'm', metrics: { tokens: 32, cost: 0.125, toolCalls: 1 } });
});

test('DSH standalone tools retain the usage and model of the actual reply', async () => {
  const session = await parse('dsh', prompt,
    { type: 'assistant/message', time: at, data: { source: { model: 'm' }, usage: { total_tokens: 10, cost: 0.5 } } },
    { type: 'tool/call', time: at, data: { callId: 'a', name: 'read', arguments: { path } } },
    { type: 'tool/result', time: at, data: { toolCallId: 'a', content: body } },
  );
  expect(session?.loads).toEqual([read]);
  expect(session?.tasks[0]).toMatchObject({ model: 'm', metrics: { tokens: 10, cost: 0.5, toolCalls: 1 } });
});

test('Muse unwraps retained frames without mixing child task streams into the parent', async () => {
  const run = (event: RecordData, kind = 'session') => ({
    recorded_at: at * 1000 + 700, payload_type: 'runtime.session',
    stream: { kind, id: 'session' }, payload: { kind: 'run', event }
  });
  const calls = { kind: 'assistant_tool_calls_committed', tool_calls: [{ call_id: 'c', name: 'read_file', args: JSON.stringify({ path }) }] };
  const done = { kind: 'tool_result_batch_committed', results: [{ tool_call_id: 'c', text: body }] };
  const metadata = {
    recorded_at: at * 1000, payload_type: 'runtime.session.metadata', stream: { kind: 'session', id: 'session' },
    payload: { record: { workspace_root: '/work' } },
  };
  const start = run({ kind: 'started', prompt: prompt.content });
  const damaged = await parse('muse', metadata, start, { children: [
    { record_json: JSON.stringify(run(calls)) }, { record_json: '{' }, { record_json: JSON.stringify(run(done)) },
  ] });
  expect(damaged?.incomplete).toBe(true);
  expect(damaged?.loads).toEqual([read]);
  const task = (model: string, usage?: RecordData) => parse('muse', metadata, start,
    run({ kind: 'model_completed', model: 'm', usage: { total_tokens: 40, cost: 0.25 } }),
    { children: [run(calls, 'task'), run(done, 'task'), run(calls), run(done)].map(frame => ({ record_json: JSON.stringify(frame) })) },
    run({ kind: 'model_completed', model, usage }),
    run({ kind: 'assistant_tool_calls_committed', tool_calls: [{ call_id: 't', name: 'bash', args: { command: 'bun test' } }] }),
    run({ kind: 'tool_result_committed', tool_call_id: 't', text: JSON.stringify({ exit_code: 0, output: '2 pass\n0 fail' }) }));
  const usage = { total_tokens: 12, cost: 0.125 };
  const session = await task('m', usage);
  expect(session?.incomplete).toBe(false);
  expect(session?.loads).toEqual([read]);
  expect(session?.tasks).toMatchObject([{
    kind: 'review', model: 'm', loadCount: 1, outcomes: { tests: false, testCommand: false },
    metrics: { tokens: 52, cost: 0.375, toolCalls: 2, checks: 1 },
  }]);
  expect((await task('other', usage))?.tasks[0].model).toBeNull();
  expect((await task('m'))?.tasks[0]).toMatchObject({ model: 'm', metrics: { tokens: null, cost: null } });
  expect((await task('m', { cost: 0 }))?.tasks[0].metrics).toMatchObject({ tokens: null, cost: 0.25 });
  expect((await task('m', { total_tokens: 0 }))?.tasks[0].metrics).toMatchObject({ tokens: 40, cost: null });

  const failed = await parse('muse', metadata, start,
    run({ kind: 'assistant_tool_calls_committed', tool_calls: [{ call_id: 'failed', name: 'bash', args: { command: `cat ${path}` } }] }),
    run({ kind: 'tool_result_batch_committed', results: [{ tool_call_id: 'failed', text: JSON.stringify({ exit_code: 1, output: body }) }] }));
  expect(failed?.loads).toEqual([]);
  expect(failed?.tasks[0].metrics?.toolCalls).toBe(1);
});

test('Muse does not accept a tool-only role supplied by a log', async () => {
  const forged = { role: 'toolCalls', content: [{ type: 'toolCall', id: 'a', name: 'read', arguments: { path } }] };
  const session = await parse('muse',
    { type: 'message', id: 'request', parentId: null, timestamp: at, message: prompt },
    { ...forged, timestamp: at, tool_calls: forged.content },
    { type: 'message', id: 'fake', parentId: 'request', timestamp: at, message: forged },
    { type: 'message', id: 'result', parentId: 'fake', timestamp: at,
      message: { role: 'toolResult', toolCallId: 'a', toolName: 'read', content: body, isError: false } });
  expect(session?.tasks[0].metrics?.toolCalls).toBe(0);
  expect(session?.loads).toEqual([]);
});

test('Kiro counts a single CLI file operation and a successful IDE read, not a directory or a missing timestamp', async () => {
  const tool = (id: string, mode: string) => ({ kind: 'toolUse', data: { name: 'read', toolUseId: id, input: { operations: [{ mode, path }] } } });
  const result = (id: string) => ({ kind: 'toolResult', data: { toolUseId: id, status: 'success', content: [{ kind: 'text', data: body }] } });
  const session = await parse('kiro',
    { kind: 'Prompt', data: { content: [{ kind: 'text', data: prompt.content }], meta: { timestamp: at / 1000 } } },
    { kind: 'AssistantMessage', data: { content: [tool('file', 'File'), tool('dir', 'Directory'), tool('untimed', 'File')] } },
    { kind: 'ToolResults', data: { content: [result('file'), result('dir')], meta: { timestamp: at / 1000 } } },
    { kind: 'ToolResults', data: { content: [result('untimed')] } },
    { timestamp: at, payload: { type: 'tool_call', toolName: 'read_file', status: 'approved', args: { path }, toolCallId: 'ide' } },
    { timestamp: at + 1, payload: { type: 'tool_result', toolCallId: 'ide', success: true, content: body } },
  );
  expect(session?.loads).toEqual([read, { ...read, at: at + 1 }]);
});

test('Auggie pairs response tool uses with request results in subsequent completed exchanges', async () => {
  const tool = (id: string) => ({ tool_use: { tool_name: 'view', tool_use_id: id, input_json: JSON.stringify({ path }) } });
  const result = (id: string) => ({ tool_result_node: { tool_use_id: id, content: body, is_error: false } });
  const session = await parse('augment', {
    sessionId: 'aug', chatHistory: [
      { completed: true, finishedAt: at, exchange: { request_message: prompt.content, response_nodes: [tool('a'), tool('b')] } },
      { completed: true, finishedAt: at, exchange: { request_nodes: [result('b')] } },
      { completed: false, finishedAt: at, exchange: { request_nodes: [result('a')] } },
    ]
  });
  expect(session?.loads).toEqual([read]);
});

for (const agent of ['codebuff', 'freebuff']) {
  test(`${agent} accepts a matching structured skill body but not an unavailable skill or an in-progress input`, async () => {
    const tool = (id: string, content: string) => ({
      type: 'tool', toolCallId: id, toolName: 'skill', input: { name: 'audit' },
      output: `name: audit\ndescription: Check work\ncontent: ${JSON.stringify(content)}`
    });
    const session = await parse(agent, { variant: 'user', content: prompt.content, timestamp: at },
      { variant: 'ai', timestamp: at, blocks: [tool('a', body), tool('b', 'Error: Skill not found'), { ...tool('c', body), type: 'tool-input' }] });
    expect(session?.loads).toEqual([{ name: 'audit', source: '?', via: 'unknown', at }]);
  });
}

test('Codebuff deduplicates calls in repeated legacy run-state snapshots', async () => {
  const messageHistory = [
    { role: 'assistant', sentAt: at, content: [{ type: 'tool-call', toolName: 'skill', toolCallId: 'x', input: { name: 'audit' } }] },
    { role: 'tool', sentAt: at, toolCallId: 'x', toolName: 'skill', content: [{ type: 'json', value: { name: 'audit', content: body } }] },
  ];
  const snapshot = { role: 'assistant', metadata: { runState: { sessionState: { mainAgentState: { messageHistory } } } } };
  const session = await parse('codebuff', snapshot, snapshot);
  expect(session?.loads).toEqual([{ name: 'audit', source: '?', via: 'unknown', at }]);
});

test('Amp requires a done run and an observed result timestamp', async () => {
  const use = (id: string) => ({ type: 'tool_use', complete: true, name: 'Read', id, input: { path } });
  const output = (id: string, status: string) => ({ type: 'tool_result', toolUseID: id, run: { status, result: { output: body } } });
  const session = await parse('amp', { role: 'assistant', usage: { timestamp: at }, content: [use('a'), use('b'), use('c')] },
    { role: 'user', meta: { sentAt: at }, content: [output('a', 'done'), output('b', 'cancelled')] },
    { role: 'user', content: [output('c', 'done')] });
  expect(session?.loads).toEqual([read]);
});

test('Jcode journal appends preserve message IDs and omit replayed reads', async () => {
  const append_messages = [
    { role: 'assistant', id: 'a', timestamp: at, content: [{ type: 'tool_use', id: 'x', name: 'read', input: { path } }] },
    { role: 'user', id: 'b', timestamp: at, content: [{ type: 'tool_result', tool_use_id: 'x', content: body }] },
  ];
  const session = await parse('jcode', { append_messages }, { append_messages });
  expect(session?.loads).toEqual([read]);
});

test('Junie path lists and Cline family UI cards do not constitute skill content', async () => {
  const junie = await parse('junie', { kind: 'UserPromptEvent', timestampMs: at, prompt: '/audit' },
    { kind: 'SessionA2uxEvent', timestampMs: at, event: { state: 'COMPLETED', agentEvent: { kind: 'ViewFilesBlockUpdatedEvent', files: [{ relativePath: path }] } } });
  expect(junie?.loads).toEqual([]);
  for (const agent of ['cline', 'roocode', 'kilocode']) {
    const session = await parse(agent, { type: 'say', say: 'user_feedback', text: '/audit', ts: at },
      { type: 'say', say: 'tool', text: JSON.stringify({ tool: 'readFile', path, content: path }), ts: at },
      { type: 'ask', ask: 'tool', text: JSON.stringify({ tool: 'useSkill', path: 'audit' }), ts: at });
    expect(session?.loads).toEqual([]);
  }
});
