import { expect, test } from 'bun:test';
import { projectKey, sourceKey } from '../src/identity';
import { parseSession } from '../src/parse';

type Entry = Record<string, unknown>;
const start = Date.UTC(2026, 0, 1);
const path = 'C:\\home\\.agents\\skills\\audit\\SKILL.md';

async function* journal(entries: (Entry | string)[], header: Entry = {}) {
  yield JSON.stringify({ type: 'title', title: 'judul pribadi' });
  yield JSON.stringify({ type: 'session', id: 's-1', cwd: 'C:/work', timestamp: new Date(start), ...header });
  let parentId: unknown = null;
  let n = 0;
  for (const entry of entries) {
    if (typeof entry === 'string') {
      yield entry;
      continue;
    }
    n++;
    const row = { id: `e${n}`, parentId, timestamp: new Date(start + n * 1000), ...entry };
    yield JSON.stringify(row);
    parentId = row.id;
  }
}

function message(role: string, content: unknown, extra: Entry = {}): Entry {
  return { type: 'message', message: { role, content, ...extra } };
}

function call(id: string, name: 'read' | 'bash', input: string) {
  const args = name === 'read' ? { path: input } : { command: input };
  return { type: 'toolCall', id, name, arguments: args };
}

function assistant(...blocks: unknown[]) {
  return message('assistant', blocks, { model: 'gpt-5.4' });
}

function result(toolCallId: string, toolName: string, text: string, extra: Entry = {}) {
  return message('toolResult', [{ type: 'text', text }], { toolCallId, toolName, isError: false, ...extra });
}

const command = {
  type: 'custom_message', customType: 'skill-prompt', attribution: 'user',
  details: { name: 'audit', path, args: 'Tinjau perubahan' }, content: 'instruksi pribadi',
};

test('resolved read metadata may name the inventory target of a skill alias', async () => {
  const alias = '/store/skills/audit/SKILL.md';
  const aliases = new Map([[sourceKey(alias), sourceKey(path)]]);
  const session = await parseSession(journal([
    assistant(call('read', 'read', alias)),
    result('read', 'read', 'Instructions', { details: { resolvedPath: path } }),
  ]), false, undefined, aliases);
  expect(session?.loads).toMatchObject([{ name: 'audit', source: sourceKey(path) }]);
});

test('a placeholder or partial prompt is not a delivered skill', async () => {
  const session = await parseSession(journal([
    { ...command, content: '[output truncated]' },
    { ...command, details: { ...command.details, truncated: true } },
    command,
  ]), false);
  expect(session?.loads).toEqual([{ name: 'audit', source: sourceKey(path), via: 'command', at: start + 3000 }]);
});

test('count verified loads, not allowlists, command text, supporting files or failed reads', async () => {
  const session = await parseSession(journal([
    { type: 'session_init', skills: ['audit'] },
    message('user', '/skill:audit'),
    { ...command, excludeFromContext: true },
    assistant(call('a', 'read', 'skill://audit/references/a.md'), call('b', 'read', 'skill://audit'),
      call('c', 'read', 'skill://audit/SKILL.md'), call('d', 'read', 'skill://audit')),
    result('a', 'read', 'referensi'),
    result('b', 'read', 'izin ditolak', { isError: true }),
    result('c', 'read', 'instruksi', { details: { resolvedPath: path, meta: { source: 'skill://audit' } } }),
    result('d', 'read', 'SKILL.md', { details: { isDirectory: true } }),
    result('c', 'read', 'duplikat'),
    command,
  ]), false);
  expect(session?.loads).toEqual([
    { name: 'audit', source: sourceKey(path), via: 'read', at: start + 7000 },
    { name: 'audit', source: sourceKey(path), via: 'command', at: start + 10000 },
  ]);
  expect(session?.incomplete).toBe(false);
  expect(session?.tasks.at(-1)?.kind).toBe('review');
});

test('preserve namespaces and avoid guessing sources, including MCP URIs', async () => {
  const session = await parseSession(journal([
    assistant(call('a', 'read', 'skill://acme/audit~2'), call('b', 'read', 'skill://figma/tools/SKILL.md'),
      call('c', 'read', path), call('d', 'read', 'skill://audit')),
    result('a', 'read', 'arahan'), result('b', 'read', 'arahan'), result('c', 'read', 'arahan'),
    result('d', 'read', `[Skill file: ${path}]\narahan`),
  ]), false);
  expect(session?.loads.map(({ name, source }) => [name, source])).toEqual([
    ['acme/audit~2', '?'], ['figma/tools', '?'], ['audit', sourceKey(path)], ['audit', sourceKey(path)],
  ]);
});

test('reject partial reads, truncated output, conflicting metadata and unmatched evidence', async () => {
  const session = await parseSession(journal([
    assistant(call('a', 'read', 'skill://audit:1-10'), call('b', 'read', 'skill://audit'),
      call('c', 'read', 'skill://audit'), call('d', 'read', 'skill://audit'), call('e', 'read', 'skill://audit'),
      call('f', 'read', 'skill://audit'), call('g', 'read', 'skill://audit')),
    result('a', 'read', 'cuplikan'),
    result('b', 'read', 'cuplikan', { details: { meta: { truncation: { nextOffset: 40 } } } }),
    result('c', 'read', 'pengganti', { prunedAt: start }),
    result('d', 'read', 'referensi', { details: { resolvedPath: '/tmp/references.md' } }),
    result('e', 'read', 'berbeda', { details: { meta: { source: 'skill://lain' } } }),
    result('f', 'bash', 'salah alat'),
    result('x', 'read', 'tanpa panggilan'),
    { ...command, content: ' ' },
  ]), false);
  expect(session?.loads).toEqual([]);
  expect(session?.incomplete).toBe(true);
});

test('read OMP SourceMeta and reject invalid or conflicting sources', async () => {
  const examples = [
    { type: 'internal', value: 'skill://audit' }, { type: 'path', value: path },
    { type: 'internal', value: 'skill://lain' }, { type: 'path', value: '/skills/lain/SKILL.md' },
    { type: 'path' }, { type: 'report', value: path }, { type: 'internal', value: 'skill://audit:1-2' },
  ];
  const session = await parseSession(journal(examples.flatMap((source, i) => [
    assistant(call(String(i), 'read', 'skill://audit')),
    result(String(i), 'read', `[Skill file: ${path}]\n---\nname: audit\n---\nInstruksi`, {
      details: { meta: { source }, resolvedPath: path },
    }),
  ])), false);
  expect(session?.loads.map(l => [l.name, l.source, l.via])).toEqual([
    ['audit', sourceKey(path), 'read'], ['audit', sourceKey(path), 'read'],
  ]);
});

test('exclude outcomes recorded before the final skill set loaded', async () => {
  const session = await parseSession(journal([
    command, assistant(call('a', 'bash', 'bun test')), result('a', 'bash', '1 fail', { isError: true }),
    assistant(call('b', 'read', 'skill://docs'), call('c', 'bash', 'bun run build')),
    result('b', 'read', 'instruksi'), result('c', 'bash', 'ok'),
    assistant(call('d', 'bash', 'bun run lint')), result('d', 'bash', 'ok'),
    assistant(call('e', 'read', 'skill://docs')), result('e', 'read', 'instruksi'),
  ]), false);
  expect(session?.tasks[0]).toMatchObject({ firstLoad: 0, loadCount: 3, outcomes: { lint: false } });
  expect(Object.keys(session!.tasks[0].outcomes)).toEqual(['lint']);
  expect(session?.tasks[0]?.metrics).toMatchObject({ toolCalls: 5, checks: 1, retries: 0, recoveries: 0 });
});

test('identify automatic loads only with clear subagent provenance', async () => {
  const hidden = { ...command, display: false, attribution: undefined };
  const child = await parseSession(journal([hidden], { forkTrigger: 'task', parentSession: '/parent' }), false);
  expect(child?.subagent).toBe(true);
  expect(child?.loads[0]?.via).toBe('autoload');
  expect((await parseSession(journal([hidden]), true))?.loads[0]?.via).toBe('autoload');
  const other = await parseSession(journal([hidden], { parentSession: 's0' }), false);
  expect(other?.subagent).toBe(false);
  expect(other?.loads[0]?.via).toBe('unknown');
});

test('skip results on sibling branches and ignore repeated entry IDs', async () => {
  const session = await parseSession(journal([
    message('user', 'Fix bug'), assistant(call('a', 'read', 'skill://audit')),
    { ...result('a', 'read', 'cabang lain'), parentId: 'e1' },
    { ...result('a', 'read', 'cabang asal'), parentId: 'e2' },
    { ...command, id: 'e4' },
  ]), false);
  expect(session?.loads).toEqual([{ name: 'audit', source: '?', via: 'read', at: start + 4000 }]);
  expect(session?.incomplete).toBe(true);
});

test('exclude the inherited fork prefix and prior costs with or without forkedAt', async () => {
  const entries = [
    command, { type: 'model_usage', usage: { cost: { total: 5 } } },
    { ...command, details: { name: 'baru', path: '/skills/baru/SKILL.md' } },
    message('assistant', [], { model: 'm', usage: { cost: { total: 0.5 } } }),
    { type: 'model_usage', usage: { cost: { total: 0.25 } } },
  ];
  for (const header of [{ branchOf: 's0', forkedAt: 'e2' }, { parentSession: '/parent', forkTrigger: 'fork', timestamp: start + 2500 }]) {
    const session = await parseSession(journal(entries, header), false);
    expect(session?.loads.map(load => load.name)).toEqual(['baru']);
    expect(session?.cost).toBe(0.75);
    expect(session?.tasks[0]?.metrics).toMatchObject({ cost: 0.5, durationMs: 1000 });
    expect(session?.durationMs).toBe(header.timestamp ? 2500 : 5000);
    expect(session?.incomplete).toBe(false);
  }
});

test('count only checks started after a load in the same task', async () => {
  const session = await parseSession(journal([
    message('user', 'Perbaiki bug login'),
    assistant(call('a', 'bash', 'bun run lint'), call('b', 'read', 'skill://audit'), call('c', 'bash', 'bun run build')),
    result('a', 'bash', 'gagal', { isError: true }), result('b', 'read', 'arahan'), result('c', 'bash', 'ok'),
    assistant(call('d', 'bash', 'bun test'), call('e', 'bash', 'bunx tsc --noEmit')),
    result('d', 'bash', '2 pass\n0 fail'), result('e', 'bash', '', { details: { exitCode: 1 } }),
    message('user', 'Tambahkan fitur ekspor'),
    assistant(call('f', 'bash', 'npm test')), result('f', 'bash', 'Tests: 1 failed, 3 passed, 4 total', { isError: true }),
  ]), false);
  expect(session?.tasks).toEqual([
    {
      at: start + 1000, kind: 'bug', model: 'gpt-5.4', firstLoad: 0, loadCount: 1,
      outcomes: { testCommand: false, tests: false, typecheck: true },
      metrics: { tokens: null, cost: null, durationMs: 7000, toolCalls: 5, checks: 2, retries: 0, recoveries: 0 },
    },
    {
      at: start + 9000, kind: 'feature', model: 'gpt-5.4', firstLoad: null, loadCount: 0,
      outcomes: { testCommand: true, tests: true },
      metrics: { tokens: null, cost: null, durationMs: 2000, toolCalls: 1, checks: 1, retries: 0, recoveries: 0 },
    },
  ]);
});

test('sum usage per reply and stop at the last activity before the next request', async () => {
  const session = await parseSession(journal([
    command,
    message('assistant', [{ type: 'toolCall', id: 'a', name: 'edit', arguments: { content: 'pribadi' } }], {
      usage: { totalTokens: 20, input: 2, output: 1, cost: { total: 0.5 } },
    }),
    { type: 'model_usage', usage: { totalTokens: 20, cost: { total: 0.5 } } },
    result('a', 'edit', 'ok'),
    message('assistant', [call('b', 'read', 'src/private.ts')], {
      usage: { input: 8, output: 5, cacheRead: 2, cacheWrite: 1 },
    }),
    { type: 'model_usage', usage: { totalTokens: 99, cost: { total: 0.25 } } },
    result('b', 'read', 'pribadi'),
    result('b', 'read', 'duplikat'),
    { ...message('user', 'Tambahkan fitur'), timestamp: start + 90000 },
  ]), false);
  expect(session?.tasks[0]?.metrics).toEqual({
    tokens: 36, cost: 0.75, durationMs: 6000, toolCalls: 2, checks: 0, retries: 0, recoveries: 0,
  });
  expect(session?.tasks[1]?.metrics).toMatchObject({ tokens: null, cost: null, durationMs: null, toolCalls: 0 });
  expect(session?.cost).toBe(1.25);
  expect(JSON.stringify(session)).not.toContain('pribadi');
});

test('distinguish zero from partial usage and reject model_usage across task boundaries', async () => {
  const session = await parseSession(journal([
    command,
    assistant(),
    { type: 'model_usage', usage: { input: 0, output: 0, cost: { total: 0 } } },
    message('user', 'Tambah fitur ekspor'),
    { type: 'model_usage', parentId: 'e2', usage: { totalTokens: 10, cost: { total: 2 } } },
    { ...message('assistant', [], { usage: { totalTokens: 4, cost: { total: 0.5 } } }), parentId: 'e4' },
    message('assistant', [], { usage: { input: 5, output: -1, cost: { total: 0.25 } } }),
    message('assistant', [], { usage: { totalTokens: 6, cost: { total: 0 } } }),
    message('user', 'Perbaiki bug'),
    message('assistant', [], { usage: { totalTokens: 4 } }),
    message('assistant', [], { usage: { totalTokens: 3, cost: { total: 1 } } }),
  ]), false);
  expect(session?.incomplete).toBe(false);
  expect(session?.tasks.map(task => [task.metrics?.tokens, task.metrics?.cost])).toEqual([
    [0, 0], [null, 0.75], [7, null],
  ]);
});

test('count a retry only after a check of the same kind has already failed', async () => {
  const session = await parseSession(journal([
    command,
    assistant(call('a', 'bash', 'bun test'), call('b', 'bash', 'bun test')),
    result('a', 'bash', '1 fail', { isError: true }), result('b', 'bash', '2 fail', { isError: true }),
    assistant(call('c', 'bash', 'bun run lint'), call('d', 'bash', 'bun test')),
    result('c', 'bash', 'ok'), result('d', 'bash', '', { details: { exitCode: 1 } }),
    assistant(call('e', 'bash', 'bun test')), result('e', 'bash', '2 pass\n0 fail'),
    assistant(call('f', 'bash', 'bun test')), result('f', 'bash', '2 pass\n0 fail'),
  ]), false);
  expect(session?.tasks[0]?.metrics).toMatchObject({ checks: 6, retries: 2, recoveries: 1 });
});

test('exclude results from calls started in an earlier task', async () => {
  const session = await parseSession(journal([
    message('user', 'Fix crash'), assistant(call('r', 'read', 'skill://audit'), call('b', 'bash', 'bun test')),
    message('user', 'Add export'), result('r', 'read', 'instruksi'), result('b', 'bash', '1 fail'),
  ]), false);
  expect(session?.tasks[1]).toMatchObject({ kind: 'feature', firstLoad: null, outcomes: {} });
  expect(session?.tasks[1]?.metrics).toMatchObject({ durationMs: null, toolCalls: 0, checks: 0 });
  expect(session?.incomplete).toBe(true);
});

test('distinguish command success from test results, missing summaries and background jobs', async () => {
  const session = await parseSession(journal([
    command,
    assistant(call('a', 'bash', 'pytest')), result('a', 'bash', '==== 2 passed in 0.01s ===='),
    assistant(call('b', 'bash', 'bun test')), result('b', 'bash', 'No tests found'),
    assistant(call('c', 'bash', 'bun test')), result('c', 'bash', '2 fail', { details: { async: { state: 'running' } } }),
    assistant(call('d', 'bash', 'bun test && bun run build')), result('d', 'bash', '2 fail', { isError: true }),
    assistant(call('e', 'bash', 'npm run lint')), result('e', 'bash', '', { details: { timedOut: true } }),
    assistant(call('f', 'bash', 'npm run lint')), result('f', 'bash', ''),
  ]), false);
  expect(session?.tasks[0]?.outcomes).toEqual({ testCommand: false, lint: false });
  expect(session?.tasks[0]?.metrics).toMatchObject({ toolCalls: 6, checks: 4, retries: 1, recoveries: 1 });
});

test('keep failures across suites in one command and require a measured pass', async () => {
  const failure = 'test result: FAILED. 0 passed; 1 failed;';
  const pass = 'test result: ok. 2 passed; 0 failed;';
  for (const [runner, output, tests, truncated] of [
    ['jest', 'Test Suites: 1 failed, 1 passed, 2 total\nTests: 2 passed, 2 total', true],
    ['vitest', 'Tests  2 passed (2)\nTest Files  1 passed, 1 failed (2)', true],
    ['jest', 'Test Suites: 2 passed, 2 total', undefined],
    ['vitest', 'Test Files  1 passed (1)\nTests  2 passed (2)', false],
    ['cargo test', `${failure}\n${pass}`, true],
    ['cargo test', `${pass}\n${failure}`, true],
    ['cargo test', `${pass}\ntest result: ok. 0 passed; 0 failed;`, false],
    ['bun test', '0 pass\n1 fail\n2 pass\n0 fail', true],
    ['bun test', '2 pass\n0 fail\n0 pass\n0 fail', false],
    ['node --test', '# pass 1\n# fail 1\n# pass 2\n# fail 0', true],
    ['bun test', '0 pass\n0 fail', undefined],
    ['bun test', '2 pass', undefined],
    ['bun test', '', undefined],
    ['cargo test', failure, undefined, true],
  ] as const) {
    const session = await parseSession(journal([
      command, assistant(call('a', 'bash', runner)), result('a', 'bash', output, { details: { truncated } }),
    ]), false);
    const task = session?.tasks[0];
    expect(task?.metrics?.checks).toBe(1);
    expect(task?.outcomes).toEqual(tests === undefined ? { testCommand: false } : { testCommand: false, tests });
  }
});

test('replace the previous test result on each completed command', async () => {
  for (const output of ['2 pass\n0 fail', 'No summary']) {
    const session = await parseSession(journal([
      command,
      assistant(call('a', 'bash', 'bun test')), result('a', 'bash', '1 fail', { isError: true }),
      assistant(call('b', 'bash', 'bun test')), result('b', 'bash', output),
    ]), false);
    expect(session?.tasks[0]?.metrics?.checks).toBe(2);
    expect(session?.tasks[0]?.outcomes).toEqual(output === 'No summary'
      ? { testCommand: false } : { testCommand: false, tests: false });
  }
});

test('recognize explicit corrections and approvals in English and Indonesian but ignore synthetic instructions', async () => {
  for (const [reply, bad] of [['Hasil sebelumnya masih salah.', true], ["That didn't work.", true],
  ['Sudah sesuai.', false], ['That fixed it!', false], ['Tambahkan filter', undefined]] as const) {
    const session = await parseSession(journal([
      command, assistant({ type: 'text', text: 'selesai' }),
      message('user', 'Masih salah', { synthetic: true }),
      message('user', 'That is wrong', { parentIrc: { from: 'parent' } }),
      message('user', [{ type: 'text', text: reply }]),
    ]), false);
    expect(session?.tasks[0]?.outcomes.correction).toBe(bad);
    if (bad === undefined) expect(session?.tasks[1]?.kind).toBe('feature');
  }
});

test('keep models and task types separate without storing raw text', async () => {
  const session = await parseSession(journal([
    message('user', 'Buat dokumentasi pribadi'), assistant(), message('assistant', [], { model: 'm2' }),
    message('user', 'Fix bug and add a feature'), message('assistant', [], { model: 'isi pesan pribadi' }),
    command, assistant(call('a', 'bash', 'bun test pribadi.ts')), result('a', 'bash', 'keluaran pribadi'),
    '{"type":',
  ]), false);
  expect(session?.project).toBe(projectKey('C:/work'));
  expect(session?.tasks.map(task => [task.kind, task.model])).toEqual([['docs', null], [null, null], ['review', 'gpt-5.4']]);
  expect(session?.incomplete).toBe(true);
  expect(JSON.stringify(session)).not.toContain('pribadi');
  expect(await parseSession(journal([], { id: '../unsafe\n' }), false)).toBeNull();
});
