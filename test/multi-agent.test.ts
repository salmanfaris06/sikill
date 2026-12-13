import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { agentSources, ompRoot, type AgentCatalog } from '../src/agents';
import { projectKey } from '../src/identity';
import { buildReport } from '../src/report';
import { scan } from '../src/scan';
import { Inspection } from '../src/inspect';

const at = Date.UTC(2026, 0, 21);
const secret = 'sensitive-text';
const path = '/private/skills/audit/SKILL.md';
const portable = (timestamp: number) => [
  { type: 'session', id: 'shared', cwd: '/demo/work', timestamp },
  { role: 'user', content: `Fix the bug ${secret}`, timestamp },
  { type: 'skill_loaded', name: 'audit', path, content: secret, timestamp },
];
const jsonl = (rows: unknown[]) => rows.map(row => JSON.stringify(row)).join('\n');

async function fixture() {
  const home = await mkdtemp(join(tmpdir(), 'sikill-agents-'));
  const database = join(home, 'stats.sqlite');
  return {
    home, database,
    async put(relative: string, data: string | Uint8Array) {
      const file = join(home, relative);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, data);
    },
    async [Symbol.asyncDispose]() { await rm(home, { recursive: true, force: true }); },
  };
}

test('CLI refuses a source database as the cache without changing its contents', async () => {
  await using local = await fixture();
  const file = join(local.home, 'history.db');
  const db = new Database(file, { create: true });
  try { db.run("CREATE TABLE messages (content TEXT); INSERT INTO messages VALUES ('private')"); }
  finally { db.close(); }
  const before = await Bun.file(file).bytes();
  const result = Bun.spawnSync([process.execPath, 'src/cli.ts', '--json', '--agent', 'hermes',
    '--sessions', local.home, '--skills', join(local.home, 'skills'), '--db', file]);
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString().trim()).toBe('Sikill: Use a new file or an existing Sikill cache for --db.');
  expect(await Bun.file(file).bytes()).toEqual(before);
});

test('one shared database counts once for each selected owner regardless of row order', async () => {
  await using local = await fixture();
  const sessions = {
    openclaw: { name: 'OpenClaw', sources: [{ dir: local.home, pattern: /^shared\.db$/ }] },
    synthetic: { name: 'Synthetic', sources: [] },
  };
  const options = { sessions, database: local.database, roots: [] };
  const db = new Database(join(local.home, 'shared.db'), { create: true });
  try {
    db.run('CREATE TABLE session_transcript_archives (session_id TEXT, encoding TEXT, archive_blob TEXT)');
    for (const providers of [['openai', 'synthetic', 'openai'], ['synthetic', 'openai', 'openai']]) {
      db.run('DELETE FROM session_transcript_archives');
      for (const [i, provider] of providers.entries()) {
        const [header, ...rest] = portable(at);
        db.query('INSERT INTO session_transcript_archives VALUES (?,?,?)')
          .run(String(i), 'json', jsonl([{ ...header, provider }, ...rest]));
      }
      const all = await scan(options);
      expect(all.agents).toMatchObject([
        { id: 'openclaw', sessions: 2, files: 1, loads: 2 },
        { id: 'synthetic', sessions: 1, files: 1, loads: 1 },
      ]);
      const selected = await scan({ ...options, filter: new Set(['synthetic']) });
      expect(selected.agents).toEqual([all.agents![1]]);
    }
  } finally { db.close(); }
});

test('OMP inventory shares the expanded root with session discovery', async () => {
  await using local = await fixture();
  const env = { PI_CODING_AGENT_DIR: ' ~/custom ' };
  const catalog = agentSources(local.home, local.home, env, process.platform);
  const root = ompRoot(local.home, local.home, env, process.platform);
  await local.put('custom/sessions/sample.jsonl', jsonl([portable(at)[0]]));
  for (const name of ['skills', 'managed-skills']) await local.put(`custom/${name}/${name}/SKILL.md`, 'Instructions');
  const data = await scan({ sessions: { omp: catalog.omp }, database: local.database,
    roots: ['skills', 'managed-skills'].map(dir => ({ dir: join(root, dir), project: null })) });
  expect(data.sessions.map(session => session.id)).toEqual(['shared']);
  expect(data.inventory.map(skill => skill.name)).toEqual(['managed-skills', 'skills']);
});

test('wrapped JSON drops only inherited deliveries through the original fork ID', async () => {
  await using local = await fixture();
  const [header, user, delivery] = portable(at);
  await local.put('imports/child.json', JSON.stringify({
    ...header, forkedAt: 'old', messages: [
      { ...delivery, id: 'old', name: 'inherited' },
      { ...user, id: 'new' },
      { ...delivery, id: 'current' },
    ],
  }));
  const sessions = { pi: { name: 'Pi', sources: [{ dir: join(local.home, 'imports'), pattern: /\.json$/ }] } };
  const data = await scan({ sessions, explicit: true, database: local.database, roots: [] });
  expect(data.sessions).toMatchObject([{ incomplete: false, loads: [{ name: 'audit' }], tasks: [{ loadCount: 1 }] }]);
});

test('compressed logs preserve records across chunks and isolate unreadable files', async () => {
  await using local = await fixture();
  const [header, user, delivery] = portable(at);
  for (const ext of ['gz', 'zst', 'zstd']) {
    const text = jsonl([{ ...header, id: ext }, { ...user, content: '文'.repeat(50000) }, delivery]);
    await local.put(`imports/${ext}.jsonl.${ext}`, ext === 'gz' ? gzipSync(text) : Bun.zstdCompressSync(text));
    await local.put(`imports/broken.jsonl.${ext}`, 'invalid');
  }
  const sessions = { codex: { name: 'Codex', sources: [{ dir: join(local.home, 'imports'), pattern: /\.jsonl\./ }] } };
  const data = await scan({ sessions, database: local.database, roots: [] });
  expect(data.agents).toMatchObject([{ sessions: 3, loads: 3, warnings: 3 }]);
  expect(data.diagnostics).toMatchObject([{ code: 'invalid-compression', count: 3 }]);
  for (const session of data.sessions) expect(session).toMatchObject({ incomplete: false, tasks: [{ loadCount: 1 }] });
});

test('OpenClaw counts each rejected archive once and reports only surviving loads', async () => {
  await using local = await fixture();
  const options = {
    sessions: { openclaw: { name: 'OpenClaw', sources: [{ dir: local.home, pattern: /^archives\.db$/ }] } },
    inspection: new Inspection(),
    database: local.database, roots: [],
  };
  const db = new Database(join(local.home, 'archives.db'), { create: true });
  try {
    db.run('CREATE TABLE unsupported (id TEXT)');
    const unsupported = await scan(options);
    expect(unsupported.agents).toMatchObject([{ status: 'unrecognized', files: 1, warnings: 0 }]);

    db.run('CREATE TABLE session_transcript_archives (session_id TEXT, encoding TEXT, archive_blob BLOB, archive_sha256 TEXT)');
    const insert = db.query('INSERT INTO session_transcript_archives VALUES (?,?,?,?)');
    const payload = Buffer.from(jsonl(portable(at)));
    insert.run('bad-digest', 'identity', payload, '0'.repeat(64));
    insert.run('bad-compression', 'zstd', Buffer.from(secret), null);
    const damaged = buildReport(await scan(options), 30, null, at);
    expect(damaged.agents).toMatchObject([{ status: 'unreadable', files: 0, sessions: 0, loads: 0, warnings: 2 }]);
    expect(damaged).toMatchObject({ warnings: 2, main: [] });

    insert.run('a', 'identity', payload, null);
    insert.run('z', 'identity', payload, null);
    const mixed = buildReport(await scan(options), 30, null, at);
    expect(mixed.agents).toMatchObject([{ status: 'observed', files: 1, sessions: 2, loads: 2, warnings: 2 }]);
    expect(mixed.warnings).toBe(2);
    expect(mixed.diagnostics).toMatchObject([
      { agent: 'openclaw', code: 'archive-digest', count: 1 },
      { agent: 'openclaw', code: 'record-decode', count: 1 },
    ]);
    expect(mixed.main).toMatchObject([{ name: 'audit', loads: 2, sessions: 2, refs: ['openclaw:a', 'openclaw:z'] }]);
    expect(JSON.stringify([mixed, damaged])).not.toMatch(/bad-digest|bad-compression|sensitive-text|private|demo\/work|sikill-agents-/);
    insert.run('another-bad-digest', 'identity', payload, '0'.repeat(64));
    const rescanned = await scan(options);
    expect(options.inspection.files(rescanned.diagnostics[0])).toMatchObject([{ path: join(local.home, 'archives.db'), count: 2 }]);
  } finally { db.close(); }
});

test('every client can import a local transcript without colliding on session ID', async () => {
  await using local = await fixture();
  const catalog = agentSources(local.home, local.home, {}, 'linux');
  const sessions: AgentCatalog = {};
  for (const [id, { name }] of Object.entries(catalog)) {
    const dir = join(local.home, 'import', id);
    await local.put(`import/${id}/example.jsonl`, jsonl(portable(at)));
    sessions[id] = { name, sources: [{ dir, pattern: /\.jsonl$/ }] };
  }
  const options = { sessions, database: local.database, roots: [], explicit: true };
  const first = await scan(options);
  const report = buildReport(first, 30, null, at);
  const expected = Object.keys(catalog).sort();
  expect(report.activity.sessions.map(s => s.agent).sort()).toEqual(expected);
  expect(report.mainSessions).toBe(expected.length);
  expect(report.main[0]).toMatchObject({ name: 'audit', loads: expected.length, sessions: expected.length });
  expect(report.coverage.tasks).toBe(expected.length);
  expect(report.warnings).toBe(0);
  expect(await scan(options)).toEqual(first);
  const db = new Database(local.database, { readonly: true });
  try {
    const facts = db.query('SELECT * FROM cache').all();
    expect(facts).toHaveLength(expected.length);
    expect(JSON.stringify([report, facts])).not.toMatch(/sensitive-text|private|demo\/work|sikill-agents-/);
  } finally { db.close(); }
});

test('automatic discovery separates shared stores, archives, usage caches and absent agents', async () => {
  await using local = await fixture();
  const catalog = agentSources(local.home, local.home, {}, 'linux');
  const rollout = (provider: string) => jsonl([
    { type: 'session_meta', payload: { id: 'shared', cwd: '/demo/work', model_provider: provider }, timestamp: at },
    { type: 'response_item', timestamp: at, payload: { type: 'function_call', call_id: 'r', name: 'exec_command', arguments: JSON.stringify({ cmd: `cat ${path}` }) } },
    { type: 'response_item', timestamp: at, payload: { type: 'function_call_output', call_id: 'r', output: `Process exited with code 0\nOutput:\n${secret}` } },
  ]);
  await local.put('.codex/sessions/2026/01/21/a.jsonl', rollout('openai'));
  await local.put('.codex/archived_sessions/a.jsonl.zst', Bun.zstdCompressSync(rollout('openai')));
  await local.put('.codex/sessions/b.jsonl', rollout('sakana'));
  await local.put('.codex/sessions/c.jsonl', rollout('synthetic'));
  await local.put('.config/tokscale/cursor-cache/usage.json', JSON.stringify({ usageEvents: [{ skill: 'NOT-a-load', tokens: 42 }] }));
  await local.put('.config/tokscale/warp-cache/usage.json', JSON.stringify({ total: 20 }));
  await local.put('.config/manicode/projects/p/chats/c/chat-messages.json', JSON.stringify([
    { role: 'assistant', timestamp: at, metadata: { runState: { sessionState: { mainAgentState: { agentType: 'base3-fast-free-m' } } } } },
    portable(at)[2],
  ]));
  await local.put('.claude/projects/p/s.jsonl', jsonl([{ sessionId: 'shared', type: 'user', timestamp: at, message: { role: 'user', content: '/skill:audit' } }]));
  await local.put('.local/share/opencode/storage/message/s/m.json', JSON.stringify({ id: 'm', sessionID: 's', role: 'assistant', time: { created: at } }));
  for (const id of ['a', 'b']) await local.put(`.local/share/opencode/storage/part/m/${id}.json`, JSON.stringify({
    sessionID: 's', type: 'tool', tool: 'skill', callID: id,
    state: { input: { name: 'audit' }, status: 'completed', output: secret, time: { end: at } },
  }));
  const options = { sessions: catalog, database: local.database, roots: [] };
  const first = await scan(options);
  const report = buildReport(first, 30, null, at);
  const status = Object.fromEntries(report.agents!.map(a => [a.id, a]));
  expect(status.codex).toMatchObject({ status: 'observed', sessions: 1, loads: 1, files: 2 });
  expect(status.sakana).toMatchObject({ status: 'observed', loads: 1 });
  expect(status.opencode).toMatchObject({ status: 'observed', loads: 2, sessions: 1 });
  expect(status.freebuff).toMatchObject({ status: 'observed', loads: 1 });
  expect(status.codebuff.status).toBe('not-found');
  expect(status.cursor.status).toBe('usage-only');
  expect(status.warp.status).toBe('usage-only');
  expect(status.claude.status).toBe('no-evidence');
  expect(status.pi.status).toBe('not-found');
  expect(report.mainSessions).toBe(5);
  expect(report.activity.total).toBe(6);
  expect(status.synthetic).toMatchObject({ status: 'observed', sessions: 1, loads: 1 });
  expect(report.subagents).toEqual([]);
  expect(report.warnings).toBe(0);
  expect(await scan(options)).toEqual(first);
  expect(JSON.stringify(report)).not.toMatch(/NOT-a-load|sensitive-text|private/);
  const filtered = await scan({ ...options, sessions: { sakana: catalog.sakana } });
  expect(filtered.sessions.map(s => s.id)).toEqual(['sakana:shared']);
  const synthetic = await scan({ ...options, filter: new Set(['synthetic']) });
  expect(synthetic.agents?.map(a => a.id)).toEqual(['synthetic']);
  expect(synthetic.sessions.map(s => s.id)).toEqual(['synthetic:shared']);
});

test('Codex origin and provider routing precede filtering and survive cache reuse', async () => {
  await using local = await fixture();
  const catalog = agentSources(local.home, local.home, {}, 'linux');
  for (const [id, provider] of [['one', 'GLHF'], ['two', 'octofriend'], ['three', 'openai'], ['four', 'openai']]) {
    await local.put(`.codex/sessions/${id}.jsonl`, jsonl([
      { type: 'session_meta', payload: { id, originator: id === 'three' ? 'openclaw' : 'codex', model_provider: provider } },
      { role: 'assistant', timestamp: at, model: 'hf:ignored', excludeFromContext: true },
      portable(at)[2],
    ]));
  }
  const options = { database: local.database, roots: [] };
  for (const [agent, expected] of [['openclaw', ['openclaw:three']], ['codex', ['codex:four']],
  ['synthetic', ['synthetic:one', 'synthetic:two']]] as const) {
    const sessions = agent === 'synthetic' ? catalog : { [agent]: catalog[agent] };
    const data = await scan({ ...options, sessions, filter: new Set([agent]) });
    expect(data.sessions.map(s => s.id).sort()).toEqual([...expected]);
  }
});

test('Crush follows registered local data directories only during automatic discovery', async () => {
  await using local = await fixture();
  const catalog = agentSources(local.home, local.home, {}, 'linux');
  const path = join(local.home, 'work');
  const registry = '.local/share/crush';
  await local.put(`${registry}/projects.json`, JSON.stringify({
    projects: [
      { path, data_dir: '.crush' }, { path, data_dir: join(path, '.crush') }, { path, data_dir: '../unregistered' },
    ]
  }));
  for (const dir of ['work/.crush', 'unregistered', '.crush']) {
    await mkdir(join(local.home, dir), { recursive: true });
    const db = new Database(join(local.home, dir, 'crush.db'), { create: true });
    try {
      db.run('CREATE TABLE messages (session_id TEXT, role TEXT, parts TEXT, created_at INTEGER)');
      const add = db.query('INSERT INTO messages VALUES (?,?,?,?)');
      add.run(dir, 'assistant', JSON.stringify([{ type: 'tool_call', data: { id: 's', name: 'skill', input: '{"name":"audit"}' } }]), at);
      add.run(dir, 'tool', JSON.stringify([{ type: 'tool_result', data: { tool_call_id: 's', content: secret, is_error: false } }]), at + 1);
    } finally { db.close(); }
  }
  const options = { sessions: { crush: catalog.crush }, database: local.database, roots: [] };
  const data = await scan(options);
  expect(data.sessions).toHaveLength(1);
  expect(data.sessions[0].project).toBe(projectKey(path));
  expect(data.agents?.[0]).toMatchObject({ sessions: 1, loads: 1 });
  const isolated = await scan({
    ...options, explicit: true, sessions: {
      crush: { name: 'Crush', sources: [{ dir: join(local.home, registry), pattern: /\.json$/ }] },
    }
  });
  expect(isolated.sessions).toEqual([]);
});

test('Jcode snapshot pairs with its journal and invalidates the cache on journal-only changes', async () => {
  await using local = await fixture();
  const catalog = agentSources(local.home, local.home, {}, 'linux');
  const options = { sessions: { jcode: catalog.jcode }, database: local.database, roots: [] };
  const base = '.jcode/sessions/session_1';
  const call = { id: 'a', role: 'assistant', timestamp: at, content: [{ type: 'tool_use', id: 'r', name: 'Read', input: { path } }] };
  await local.put(`${base}.json`, JSON.stringify({ id: 'first', working_dir: '/demo/work', messages: [call] }));
  await local.put(`${base}.journal.jsonl`, jsonl([{ append_messages: [call] }]));
  expect((await scan(options)).sessions[0].loads).toHaveLength(0);
  const done = { id: 'b', role: 'user', timestamp: at, content: [{ type: 'tool_result', tool_use_id: 'r', content: secret }] };
  await local.put(`${base}.journal.jsonl`, jsonl([{ append_messages: [call, done] }]));
  const result = await scan(options);
  expect(result.agents?.[0]).toMatchObject({ sessions: 1, files: 2, loads: 1 });
  expect(result.sessions[0].project).toBe(projectKey('/demo/work'));
  expect(await scan(options)).toEqual(result);
});

test('Claude Desktop binary cache alone cannot establish loads; duplicate roots retain sanitized facts', async () => {
  await using local = await fixture();
  const catalog = agentSources(local.home, local.home, { GJC_CODING_AGENT_DIR: '~/.gjc/agent' }, 'linux');
  const dir = '.config/Claude/IndexedDB/https_claude.ai_0.indexeddb.leveldb';
  await local.put(`${dir}/CURRENT`, 'MANIFEST-000001\n');
  await local.put(`${dir}/MANIFEST-000001`, jsonl(portable(at)));
  await local.put('.gjc/agent/sessions/one.jsonl', jsonl([...portable(at),
  { role: 'assistant', timestamp: at, model: 'file:///private/models/local', content: secret }]));
  const options = { sessions: { claude: catalog.claude, gjc: catalog.gjc }, database: local.database, roots: [] };
  const data = await scan(options);
  expect(data.agents?.[0]).toMatchObject({ status: 'unrecognized', loads: 0, files: 1 });
  expect(data.sessions[0].tasks[0].model).toBeNull();
  expect(await scan(options)).toEqual(data);
  const db = new Database(local.database, { readonly: true });
  try {
    const facts = db.query('SELECT facts FROM cache').all();
    expect(facts).toHaveLength(1);
    expect(JSON.stringify(facts)).not.toMatch(/sensitive-text|private/);
  } finally { db.close(); }
});

test('damaged and unreadable sources cannot suppress other agents or leak raw data', async () => {
  await using local = await fixture();
  const catalog = agentSources(local.home, local.home, {}, 'linux');
  await local.put('.codex/sessions/bad.jsonl.zst', 'not a compressed file');
  await local.put('.claude/transcripts/bad.jsonl', `${jsonl(portable(at))}\n{broken`);
  await local.put('.config/tokscale/warp-cache/usage.json', '{broken');
  await local.put('.config/tokscale/cursor-cache/usage.csv', 'Date,Kind,Model,Total Tokens\n2026-01-01,private,test,42');
  await local.put('.hermes/state.db', 'not a database');
  const options = { sessions: catalog, database: local.database, roots: [] };
  const report = buildReport(await scan(options), 30, null, at);
  const status = Object.fromEntries(report.agents!.map(a => [a.id, a.status]));
  expect(status).toMatchObject({ claude: 'observed', codex: 'unreadable', warp: 'unreadable', cursor: 'usage-only', hermes: 'unreadable' });
  expect(report).toMatchObject({ mainSessions: 1, warnings: 3, incompleteSessions: 1 });
  expect(report.diagnostics).toMatchObject([
    { agent: 'codex', code: 'invalid-compression', count: 1 },
    { agent: 'hermes', code: 'database-read', count: 1 },
    { agent: 'warp', code: 'invalid-usage', count: 1 },
  ]);
  expect(JSON.stringify(report)).not.toMatch(/broken|private|not a database/);
  const controller = new AbortController();
  controller.abort();
  await expect(scan(options, controller.signal)).rejects.toThrow();
});

test('inspection never adds local file names to JSON or redirected reports', async () => {
  await using local = await fixture();
  await local.put(`imports/${secret}.jsonl`, '{invalid');
  await local.put(`skills/${secret}/SKILL.md`, '---\nname: [bad\n---\n');
  for (const args of [[], ['--json'], ['--agents', '--json']]) {
    const result = Bun.spawnSync([process.execPath, 'src/cli.ts', '--inspect', ...args,
      '--sessions', join(local.home, 'imports'), '--skills', join(local.home, 'skills'), '--db', local.database]);
    expect(result.exitCode).toBe(0);
    const output = result.stdout.toString();
    expect(output + result.stderr.toString()).not.toMatch(/sensitive-text|sikill-agents-|\.jsonl/);
    const report = JSON.parse(output);
    if (args.includes('--agents')) expect(report).toMatchObject([{ id: 'omp', warnings: 1 }]);
    else expect(report).toMatchObject({ warnings: 2, diagnostics: [{ code: 'skill-yaml' }, { code: 'invalid-header' }] });
  }
});

test('CLI reports only public diagnostics when an isolated import fails', async () => {
  await using local = await fixture();
  await local.put('imports/one.jsonl', jsonl(portable(at)));
  await local.put('blocked', 'not a directory');
  const cases = [
    ['invalid', local.database, 'Unknown agent. Use --agents to list valid IDs.'],
    ['claude,codex', local.database, 'Use --sessions DIR with at most one --agent ID.'],
    ['omp', join(local.home, 'blocked', 'stats.sqlite'), 'Could not open the report. Check --help, input paths and permissions.'],
  ];
  for (const [agent, db, message] of cases) {
    const result = Bun.spawnSync([process.execPath, 'src/cli.ts', '--json', '--agent', agent,
      '--sessions', join(local.home, 'imports'), '--skills', join(local.home, 'skills'), '--db', db]);
    expect(result.exitCode).toBe(1);
    expect(result.stdout.toString()).toBe('');
    expect(result.stderr.toString().trim()).toBe(`Sikill: ${message}`);
    expect(result.stderr.toString()).not.toContain(local.home);
  }
});

test('CLI isolates imports, filters local sources, lists evidence and rejects ambiguous input', async () => {
  await using local = await fixture();
  const now = Date.now() - 2000;
  await local.put('imports/one.jsonl', jsonl(portable(now)));
  await local.put('skills/audit/SKILL.md', '# audit');
  await local.put('mirror/warp-cache/usage.json', JSON.stringify({ requests: 7 }));
  await local.put('mirror/capy-cache/usage.json', JSON.stringify({ requests: 2 }));
  const run = (...params: string[]) => Bun.spawnSync([process.execPath, 'src/cli.ts', '--db', local.database, '--skills', join(local.home, 'skills'), ...params], {
    env: { ...process.env, TOKSCALE_CONFIG_DIR: join(local.home, 'mirror'), TOKSCALE_EXTRA_DIRS: '' },
  });
  const dir = join(local.home, 'imports');
  const response = run('--agent', 'warp', '--sessions', dir, '--json');
  expect(response.exitCode).toBe(0);
  const report = JSON.parse(response.stdout.toString());
  expect(report.main[0].refs).toEqual(['warp:shared']);
  expect(report.agents).toMatchObject([{ id: 'warp', status: 'observed', loads: 1 }]);
  expect(report.activity.sessions[0].agent).toBe('warp');
  const list = run('--agents', '--agent', 'warp,capy', '--agent', 'warp', '--json');
  expect(list.exitCode).toBe(0);
  expect(JSON.parse(list.stdout.toString()).map((s: { status: string }) => s.status)).toEqual(['usage-only', 'usage-only']);
  expect(run('--agents', '--agent', 'capy').stdout.toString()).toContain('usage-only');
  for (const id of ['__proto__', 'invalid', 'claude,codex', '']) {
    const bad = run('--agent', id, '--sessions', dir, '--json');
    expect(bad.exitCode).toBe(1);
    expect(bad.stdout.toString()).toBe('');
    expect(bad.stderr.toString()).not.toContain(local.home);
  }
});

for (const { name, ancestry, childId, copiedAt } of [
  { name: 'main', ancestry: {} },
  { name: 'task', ancestry: { forkTrigger: 'task' }, childId: 'shared' },
  { name: 'sidechain', ancestry: { isSidechain: true, agentId: 'child' }, childId: 'child' },
  { name: 'subagent', ancestry: { source: { subagent: true, extra: secret } }, childId: 'shared' },
  { name: 'fork point', ancestry: { forkedAt: 'old' }, copiedAt: at },
  { name: 'parent session', ancestry: { parentSession: 'parent' }, copiedAt: at - 1000 },
  { name: 'branch', ancestry: { branchOf: 'parent' }, copiedAt: at - 1000 },
]) {
  test(`Pi ${name} ancestry agrees across wrapped JSON, arrays and JSONL`, async () => {
    await using local = await fixture();
    const header = { type: 'session', id: 'shared', cwd: '/demo/work', timestamp: at, ...ancestry };
    const prompt = (id: string, parentId: string | null, timestamp: number) => ({
      type: 'message', id, parentId, timestamp,
      message: { role: 'user', content: `<skill name="${id}" location="${path}">\n${secret}\n</skill>\nReview changes` },
    });
    const messages = copiedAt === undefined ? [prompt('audit', null, at)]
      : [prompt('old', null, copiedAt), prompt('audit', 'old', at)];
    const rows = [header, ...messages];
    for (const [file, data] of [
      ['wrapped/session.json', JSON.stringify({ ...header, messages })],
      ['array/session.json', JSON.stringify(rows)],
      ['lines/session.jsonl', jsonl(rows)],
    ]) {
      await local.put(file, data);
      const dir = join(local.home, dirname(file));
      const sessions = { pi: { name: 'Pi', sources: [{ dir, pattern: /\.jsonl?$/ }] } };
      const options = { sessions, database: local.database, roots: [], explicit: true };
      const first = await scan(options);
      const id = `pi:${childId ?? 'shared'}`;
      expect(first.sessions).toMatchObject([{
        id, project: projectKey('/demo/work'), subagent: !!childId, incomplete: false,
        loads: [{ name: 'audit', at, via: 'command' }], tasks: [{ at, kind: 'review', loadCount: 1 }],
      }]);
      const report = buildReport(first, 30, null, at);
      expect(report.agents).toMatchObject([{ files: 1, sessions: 1, loads: 1 }]);
      expect(report.mainSessions).toBe(childId ? 0 : 1);
      expect(report.activity.total).toBe(childId ? 0 : 1);
      expect(report.coverage.tasks).toBe(childId ? 0 : 1);
      expect(childId ? report.main : report.subagents).toEqual([]);
      expect(childId ? report.subagents : report.main).toMatchObject([{ refs: [id], loads: 1 }]);
      expect(await scan(options)).toEqual(first);
      expect(JSON.stringify(report)).not.toMatch(/sensitive-text|private|demo\/work|sikill-agents-/);
    }
    const db = new Database(local.database, { readonly: true });
    try {
      const facts = db.query('SELECT * FROM cache').all();
      expect(facts).toHaveLength(3);
      expect(JSON.stringify(facts)).not.toMatch(/sensitive-text|private|demo\/work|sikill-agents-/);
    } finally { db.close(); }
  });
}

test('Muse committed calls preserve a measured exact comparison across scans', async () => {
  await using local = await fixture();
  for (const id of ['loaded', 'baseline']) {
    const stream = { kind: 'session', id };
    const recorded_at = at * 1000;
    const run = (event: object) => ({ stream, recorded_at, payload_type: 'runtime.session', payload: { kind: 'run', event } });
    const completion = run({ kind: 'model_completed', model: 'm', usage: { total_tokens: 12, cost: 0.125 } });
    const rows = [
      { stream, recorded_at, payload_type: 'runtime.session.metadata', payload: { record: { workspace_root: '/demo/work' } } },
      run({ kind: 'started', prompt: `Review ${secret}` }),
    ];
    if (id === 'loaded') rows.push(completion,
      run({ kind: 'assistant_tool_calls_committed', tool_calls: [{ call_id: 'r', name: 'read_file', args: { path } }] }),
      run({ kind: 'tool_result_committed', call_id: 'r', text: secret }));
    rows.push(completion,
      run({ kind: 'assistant_tool_calls_committed', tool_calls: [{ call_id: 't', name: 'bash', args: { command: 'bun test' } }] }),
      run({ kind: 'tool_result_committed', call_id: 't', text: '2 pass\n0 fail' }));
    await local.put(`muse/${id}.jsonl`, jsonl(rows));
  }
  const sessions = { muse: { name: 'Muse', sources: [{ dir: join(local.home, 'muse'), pattern: /\.jsonl$/ }] } };
  const options = { sessions, database: local.database, roots: [], explicit: true };
  const first = await scan(options);
  const report = buildReport(first, 30, null, at);
  expect(report.coverage).toMatchObject({ tasks: 1, eligible: 1, incomplete: 0 });
  const row = report.main[0];
  expect(row).toMatchObject({ loads: 1, review: false, impact: { recommendation: 'insufficient' } });
  expect(row.sources[0].comparisons.find(c => c.indicator === 'tests')).toMatchObject({
    match: 'exact', model: 'm', review: false,
    withSkill: { known: 1, bad: 0, refs: ['muse:loaded'] },
    baseline: { known: 1, bad: 0, refs: ['muse:baseline'] },
  });
  expect(buildReport(await scan(options), 30, null, at)).toEqual(report);
  const db = new Database(local.database, { readonly: true });
  try {
    const facts = db.query('SELECT * FROM cache').all();
    expect(facts).toHaveLength(2);
    expect(JSON.stringify([report, facts])).not.toMatch(/sensitive-text|private|demo\/work|sikill-agents-|bun test|2 pass/);
  } finally { db.close(); }
});
