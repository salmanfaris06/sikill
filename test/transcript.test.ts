import { expect, test } from 'bun:test';
import { parseTranscript } from '../src/transcript';
import { projectKey, sourceKey } from '../src/identity';

const at = Date.UTC(2026, 2, 10);
const path = '/private/.agents/skills/audit/SKILL.md';
const secret = 'PRIVATE-BODY';
const header = { type: 'session', id: 'same', timestamp: at, cwd: '/sample/repo' };
const read = { type: 'tool_use', id: 'read', name: 'Read', input: { file_path: path } };
const reply = { type: 'tool_result', tool_use_id: 'read', content: secret };
const claude = (uuid: string, parentUuid: string | null, role: string, content: unknown) => ({
  type: role, uuid, parentUuid, sessionId: 'session', cwd: '/sample/repo', timestamp: at, message: { role, content, model: 'm' },
});

test('Claude preserves branches, task outcomes, duplicate entries and metadata-only launches', async () => {
  const rows = [
    claude('one', null, 'user', 'Fix the bug'), claude('two', 'one', 'assistant', [read]),
    claude('three', 'two', 'user', [reply]), claude('three', 'two', 'user', [reply]),
    claude('four', 'three', 'assistant', [{ type: 'tool_use', id: 'test', name: 'Bash', input: { command: 'bun test' } }]),
    claude('five', 'four', 'user', [{ type: 'tool_result', tool_use_id: 'test', content: '1 pass\n0 fail', is_error: false }]),
  ];
  const session = await parseTranscript('claude', rows, 'fallback', false);
  expect(session).toMatchObject({ id: 'session', incomplete: false, project: projectKey('/sample/repo') });
  expect(session?.loads).toEqual([{ name: 'audit', source: sourceKey(path), via: 'read', at }]);
  expect(session?.tasks).toHaveLength(1);
  expect(session?.tasks[0]).toMatchObject({ kind: 'bug', model: 'm', outcomes: { testCommand: false, tests: false } });
  expect(JSON.stringify(session)).not.toMatch(/PRIVATE|private|Fix the bug|bun test/);
  const sibling = await parseTranscript('claude', [rows[0], rows[1], claude('other', 'one', 'user', [reply])], 'fallback', false);
  expect(sibling?.loads).toEqual([]);
  const matched = await parseTranscript('claude', [rows[0], rows[1], claude('other', 'one', 'user', [reply]), rows[2]], 'fallback', false);
  expect(matched?.loads).toEqual(session!.loads);
  const skill = [rows[0], claude('a', 'one', 'assistant', [{ ...read, name: 'Skill', input: { skill: 'audit' } }]),
  claude('b', 'a', 'user', [{ ...reply, content: 'Launching skill: audit' }])];
  expect((await parseTranscript('claude', skill, 'fallback', false))?.loads).toEqual([]);
  const meta = { ...claude('c', 'b', 'user', `Base directory for this skill: /private/.agents/skills/audit\n\n${secret}`), isMeta: true };
  expect((await parseTranscript('claude', [...skill, meta], 'fallback', false))?.loads).toEqual([
    { name: 'audit', source: sourceKey(path), via: 'unknown', at },
  ]);
});

test('Codex rollouts require a successful complete read, not shell mentions or user commands', async () => {
  const item = (payload: object) => ({ type: 'response_item', timestamp: at, payload });
  const start = { type: 'session_meta', payload: { id: 'turn', cwd: '/sample/repo', model_provider: 'sakana' }, timestamp: at };
  const request = item({ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Fix the bug' }] });
  const testRead = async (cmd: string, output: string) => parseTranscript('codex', [start, request,
    { type: 'turn_context', payload: { model: 'm' } },
    item({ type: 'function_call', call_id: 'a', name: 'exec_command', arguments: JSON.stringify({ cmd }) }),
    item({ type: 'function_call_output', call_id: 'a', output }),
  ], 'fallback', false);
  const successful = `Wall time: 0.02 seconds\nProcess exited with code 0\nOriginal token count: 10\nOutput:\n${secret}`;
  const result = await testRead(`cat '${path}'`, successful);
  expect(result).toMatchObject({ id: 'turn', agent: 'sakana', incomplete: false, tasks: [{ kind: 'bug', model: 'm', loadCount: 1 }] });
  expect(result?.loads[0].source).toBe(sourceKey(path));
  for (const cmd of [`echo cat ${path}`, `cat ${path} | head`, `cat ${path} && false`, `cat ${path}.bak`]) {
    expect((await testRead(cmd, successful))?.loads).toEqual([]);
  }
  for (const output of [successful.replace('code 0', 'code 1'), 'permission denied', successful.replace(secret, '[output truncated]')]) {
    expect((await testRead(`cat ${path}`, output))?.loads).toEqual([]);
  }
  const truncated = JSON.stringify({ output: secret, metadata: { exit_code: 0, truncated: true } });
  expect((await testRead(`cat ${path}`, truncated))?.loads).toEqual([]);
  const injection = item({ type: 'message', role: 'user', content: [{ type: 'input_text', text: `<skill>\n<name>audit</name>\n<path>${path}</path>\n${secret}\n</skill>` }] });
  expect((await parseTranscript('codex', [start, request, injection], 'fallback', false))?.loads[0].name).toBe('audit');
});

test('Gemini inline tools preserve successful results only; missing projects stay unknown', async () => {
  const tool = {
    id: 'r', name: 'activate_skill', args: { name: 'audit' }, status: 'success',
    result: [{ functionResponse: { response: { output: secret } } }]
  };
  const session = await parseTranscript('gemini', [{ type: 'user', content: 'Review this', timestamp: at },
  { type: 'gemini', timestamp: at, model: 'gemini', tokens: { total: 42 }, toolCalls: [tool, { ...tool, id: 'b', status: 'error' }] },
  ], 'fallback', false);
  expect(session?.project).toBe('?');
  expect(session?.loads).toEqual([{ at, name: 'audit', via: 'unknown', source: '?' }]);
  expect(session?.tasks[0].metrics).toMatchObject({ tokens: 42, toolCalls: 2 });
});

test('Pi skill expansion retains ancestry and ignores copied history', async () => {
  const message = {
    type: 'message', id: 'e', parentId: null, timestamp: at,
    message: { role: 'user', content: `<skill name="audit" location="${path}">\n${secret}\n</skill>\nReview changes` }
  };
  const session = await parseTranscript('pi', [{ ...header, forkedAt: 'e' }, message, { ...message, id: 'f', parentId: 'e' }], 'other', true);
  expect(session?.subagent).toBe(true);
  expect(session?.loads).toEqual([{ at, name: 'audit', source: sourceKey(path), via: 'command' }]);
});

test('metadata preserves Pi ancestry, while a second transcript cannot complete the first read', async () => {
  const call = {
    type: 'message', id: 'a', parentId: null, timestamp: at, message: {
      role: 'assistant', content: [{ type: 'toolCall', id: 'r', name: 'read', arguments: { path } }],
    }
  };
  const change = { type: 'model_change', id: 'b', parentId: 'a', timestamp: at, model: 'new' };
  const result = {
    type: 'message', id: 'c', parentId: 'b', timestamp: at, message: {
      role: 'toolResult', toolName: 'read', toolCallId: 'r', content: secret, isError: false,
    }
  };
  const session = await parseTranscript('pi', [header, call, change, result], 'other', false);
  expect(session?.loads).toHaveLength(1);
  expect(session?.incomplete).toBe(false);
  expect(await parseTranscript('pi', [header, call, change, { ...header, id: 'new' }, result], 'other', false)).toBeNull();
});

test('Cline skill invocation requires successful content, not listing or cancelled events', async () => {
  const calls = ['invoke', 'list'].map(command => ({ type: 'tool_use', id: command, name: 'skills', input: { command, skill: 'audit' } }));
  const results = calls.map(call => ({ ...reply, tool_use_id: call.id }));
  const session = await parseTranscript('cline', [header, { role: 'assistant', content: calls, timestamp: at },
    { role: 'user', content: results, timestamp: at },
    { type: 'skill_loaded', name: 'audit', content: secret, status: 'cancelled', timestamp: at },
  ], 'other', false);
  expect(session?.loads).toEqual([{ at, name: 'audit', source: '?', via: 'unknown' }]);
});

test('OpenAI tool calls reject unavailable, failed, partial and mismatched returns', async () => {
  const call = { id: 'id', function: { name: 'read_file', arguments: JSON.stringify({ path }) } };
  const result = { role: 'tool', tool_call_id: 'id', timestamp: at, content: secret, isError: false };
  const parse = (output: object, input = call) => parseTranscript('cursor', [header, { role: 'assistant', tool_calls: [input], timestamp: at }, output], 'a', false);
  expect((await parse(result))?.loads).toHaveLength(1);
  for (const change of [{ tool_call_id: 'other' }, { isError: true }, { isError: undefined }, { truncated: true },
  { partial: true }, { success: false }, { status: 'cancelled' }, { timestamp: undefined }, { content: '' }]) {
    expect((await parse({ ...result, ...change }))?.loads).toEqual([]);
  }
  const partial = { ...call, function: { ...call.function, arguments: JSON.stringify({ path, limit: 20 }) } };
  expect((await parse(result, partial))?.loads).toEqual([]);
});
