import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { databaseSessions } from '../src/databases';
import { projectKey, sourceKey } from '../src/identity';

const now = Date.UTC(2026, 2, 4);
const instructions = 'Private skill instructions';
const path = '/home/private/.agents/skills/audit/SKILL.md';
const prompt = 'Review this change';
const tool = { id: 'a', name: 'skill', input: { name: 'audit' } };
const part = {
  type: 'tool', tool: tool.name, callID: tool.id,
  state: { status: 'completed', input: tool.input, output: instructions, time: { end: now + 1000 } }
};

async function fixture(create: (db: Database) => void, check: (file: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'sikill-db-'));
  try {
    const file = join(dir, 'fixture.db');
    const db = new Database(file, { create: true });
    try { create(db); } finally { db.close(); }
    await check(file);
  } finally { await rm(dir, { recursive: true, force: true }); }
}

async function loaded(agent: string, file: string, id = 'one') {
  const sessions = await databaseSessions(agent, file);
  expect(sessions.map(session => [session.id, session.loads.map(load => load.name)])).toEqual([[id, ['audit']]]);
  const facts = JSON.stringify(sessions);
  expect(facts).not.toContain(instructions);
  expect(facts).not.toContain('/home/private');
  expect(facts).not.toContain(prompt);
  return sessions[0];
}

test('OpenCode and Kilo join message parts; MiMo filters the shared store before parsing', async () => {
  await fixture(db => {
    db.run(`CREATE TABLE session (id TEXT PRIMARY KEY, directory TEXT, version TEXT, parent_id TEXT);
      CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, data TEXT);
      CREATE TABLE part (id TEXT, message_id TEXT, session_id TEXT, time_created INTEGER, data TEXT);
      INSERT INTO session VALUES ('cli','/home/private/app','1.0',NULL), ('desktop','/home/private/app',' Desktop-2.0','cli');`);
    for (const id of ['desktop', 'cli']) {
      db.run('INSERT INTO message VALUES (?,?,?)', [`${id}-user`, id, JSON.stringify({ role: 'user' })]);
      db.run('INSERT INTO message VALUES (?,?,?)', [`${id}-bot`, id, JSON.stringify({
        role: 'assistant', modelID: 'model-1', tokens: { input: 30, output: 12 }, cost: 0.25,
      })]);
      const insert = db.query('INSERT INTO part VALUES (?,?,?,?,?)');
      insert.run('p2', `${id}-bot`, id, now + 1, JSON.stringify(part));
      insert.run('p1', `${id}-user`, id, now, JSON.stringify({ type: 'text', text: prompt }));
      insert.run('p3', `${id}-bot`, id, now + 2, JSON.stringify({ ...part, callID: 'b', state: { ...part.state, status: 'error' } }));
    }
  }, async file => {
    const original = await Bun.file(file).bytes();
    const cli = await loaded('micode', file, 'cli');
    expect(cli.project).toBe(projectKey('/home/private/app'));
    expect(cli.tasks[0]).toMatchObject({ loadCount: 1, model: 'model-1', metrics: { tokens: 42, cost: 0.25, toolCalls: 2 } });
    expect(cli.loads[0].at).toBe(now + 1000);
    expect((await loaded('micode-desktop', file, 'desktop')).subagent).toBe(true);
    for (const agent of ['opencode', 'kilo', 'zcode']) {
      const sessions = await databaseSessions(agent, file);
      expect(sessions.map(s => [s.id, s.loads.length])).toEqual([['cli', 1], ['desktop', 1]]);
    }
    expect(await Bun.file(file).bytes()).toEqual(original);
  });
});

test('OpenCode counts interleaved messages once without reordering their parts', async () => {
  await fixture(db => {
    db.run(`CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, data TEXT);
      CREATE TABLE part (message_id TEXT, time_created INTEGER, data TEXT);`);
    const message = db.query("INSERT INTO message VALUES (?,'one',?)");
    message.run('user', JSON.stringify({ role: 'user' }));
    message.run('a', JSON.stringify({ role: 'assistant', tokens: { input: 30, output: 12 }, cost: 0.25 }));
    message.run('b', JSON.stringify({ role: 'assistant', tokens: { input: 10, output: 3 }, cost: 0.5 }));
    const insert = db.query('INSERT INTO part VALUES (?,?,?)');
    insert.run('user', now, JSON.stringify({ type: 'text', text: prompt }));
    for (const [id, offset, name] of [['a', 1, 'audit'], ['b', 2, 'lint'], ['a', 3, 'review']] as const) {
      insert.run(id, now + offset, JSON.stringify({
        ...part, callID: name, state: { ...part.state, input: { name }, time: { end: now + offset } },
      }));
    }
  }, async file => {
    const [session] = await databaseSessions('opencode', file);
    expect(session.loads.map(load => load.name)).toEqual(['audit', 'lint', 'review']);
    expect(session.cost).toBe(0.75);
    expect(session.tasks[0].metrics).toMatchObject({ tokens: 55, cost: 0.75, toolCalls: 3 });
  });
});

test('OpenCode v2 reads completed tool content without promoting token-only rows', async () => {
  await fixture(db => {
    db.run(`CREATE TABLE session_v2 (id TEXT PRIMARY KEY, directory TEXT);
      CREATE TABLE session_message (session_id TEXT, type TEXT, time_created INTEGER, data TEXT);
      INSERT INTO session_v2 VALUES ('one','/home/private/v2');`);
    const insert = db.query('INSERT INTO session_message VALUES (?,?,?,?)');
    insert.run('ledger', 'assistant', now, JSON.stringify({ tokens: { input: 50, output: 60 } }));
    insert.run('one', 'user', now, JSON.stringify({ text: prompt }));
    insert.run('one', 'assistant', now + 1, JSON.stringify({
      model: { id: 'model-2' }, content: [{
        type: 'tool', id: 'a', name: 'skill', time: { completed: now + 2000 },
        state: { status: 'completed', input: tool.input, content: [{ type: 'text', text: instructions }] },
      }]
    }));
  }, async file => {
    const session = await loaded('opencode', file);
    expect(session.project).toBe(projectKey('/home/private/v2'));
    expect(session.loads[0].at).toBe(now + 2000);
  });
});

test('Hermes matches successful skill_view calls, not resources or failure JSON', async () => {
  await fixture(db => {
    db.run(`CREATE TABLE sessions (id TEXT, cwd TEXT, started_at REAL, model TEXT);
      CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content TEXT, tool_calls TEXT, tool_call_id TEXT, timestamp REAL);`);
    db.run('INSERT INTO sessions VALUES (?,?,?,?)', ['one', '/home/private/app', now / 1000, 'model-1']);
    const insert = db.query("INSERT INTO messages VALUES (NULL,'one',?,?,?,?,?)");
    insert.run('user', prompt, null, null, now / 1000);
    for (const id of ['good', 'resource', 'failed', 'unchanged']) {
      const args = { name: 'audit', file_path: id === 'resource' ? 'references/note.md' : undefined };
      insert.run('assistant', null, JSON.stringify([{ id, function: { name: 'skill_view', arguments: JSON.stringify(args) } }]), null, now / 1000);
      const response = id === 'unchanged' ? { success: true, content_returned: false, dedup: true }
        : { success: id !== 'failed', content: instructions };
      insert.run('tool', JSON.stringify(response), null, id, now / 1000 + 1);
    }
  }, async file => {
    expect((await loaded('hermes', file)).loads[0].at).toBe(now + 1000);
  });
});

test('Hermes rejects positive truncated line counts and boolean truncation flags', async () => {
  await fixture(db => {
    db.run('CREATE TABLE messages (session_id TEXT, role TEXT, content TEXT, tool_calls TEXT, tool_call_id TEXT, timestamp INTEGER)');
    const insert = db.query("INSERT INTO messages VALUES ('one',?,?,?,?,?)");
    const responses = [
      { truncated: false, truncated_lines: 0 },
      { truncated: false, truncated_lines: 2 },
      { truncated: true, truncated_lines: 0 },
      { truncated_lines: true },
    ];
    for (const [i, flags] of responses.entries()) {
      const id = `call-${i}`;
      const calls = [{ id, function: { name: 'skill_view', arguments: tool.input } }];
      insert.run('assistant', null, JSON.stringify(calls), null, now + i * 2);
      insert.run('tool', JSON.stringify({ success: true, content: instructions, ...flags }), null, id, now + i * 2 + 1);
    }
  }, async file => {
    const session = await loaded('hermes', file);
    expect(session.loads[0].at).toBe(now + 1);
  });
});

test('Goose decodes both response formats and rejects errors inside a successful RPC', async () => {
  await fixture(db => {
    db.run('CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content_json TEXT, created_timestamp INTEGER)');
    const insert = db.query("INSERT INTO messages VALUES (NULL,'one',?,?,?)");
    for (const id of ['legacy', 'failed', 'resource']) {
      const name = id === 'resource' ? 'audit/guide' : 'audit';
      insert.run('assistant', JSON.stringify([{
        type: 'toolRequest', id,
        toolCall: { status: 'success', value: { name: 'load_skill', arguments: { name } } }
      }]), now / 1000);
      const content = [{ type: 'text', text: instructions }];
      const value = id === 'legacy' ? content : { content, isError: id === 'failed' };
      insert.run('user', JSON.stringify([{ type: 'toolResponse', id, toolResult: { status: 'success', value } }]), now / 1000 + 1);
    }
  }, async file => { await loaded('goose', file); });
});

test('Zed reads compressed native threads, skips imported threads and token-only snapshots', async () => {
  await fixture(db => {
    db.run('CREATE TABLE threads (id TEXT, data BLOB, data_type TEXT, updated_at TEXT, folder_paths TEXT)');
    const thread = {
      model: { model: 'model-1' }, messages: [
        { timestamp: now, User: { content: [{ Text: prompt }] } },
        {
          timestamp: now + 1, Agent: {
            content: [{ ToolUse: { ...tool, input: { type: 'json', value: tool.input } } }],
            tool_results: { a: { tool_use_id: 'a', is_error: false, content: [{ Text: instructions }] } },
          }
        },
      ]
    };
    const insert = db.query('INSERT INTO threads VALUES (?,?,?,?,?)');
    insert.run('one', Bun.zstdCompressSync(JSON.stringify(thread)), 'zstd', new Date(now).toISOString(), '/home/private/zed');
    insert.run('mirror', Buffer.from(JSON.stringify({ ...thread, imported: true })), 'json', null, null);
    insert.run('ledger', Buffer.from('{"cumulative_token_usage":{"input_tokens":200}}'), 'json', null, null);
  }, async file => {
    const session = await loaded('zed', file);
    expect(session.tasks[0].loadCount).toBe(1);
    expect(session.project).toBe(projectKey('/home/private/zed'));
  });
});

test('Zed warns on damaged compression and malformed JSON, not valid snapshots without messages', async () => {
  await fixture(db => {
    db.run('CREATE TABLE threads (id TEXT, data BLOB, data_type TEXT)');
    const insert = db.query("INSERT INTO threads VALUES (?,?,'zstd')");
    const thread = Bun.zstdCompressSync(JSON.stringify({ messages: [
      { timestamp: now, User: { content: prompt } },
      { timestamp: now + 1, Agent: {
        content: [{ ToolUse: tool }], tool_results: { a: { is_error: false, content: instructions } },
      } },
    ] }));
    insert.run('first', thread);
    insert.run('broken', Buffer.from('not compressed'));
    insert.run('snapshot', Bun.zstdCompressSync('{"cumulative_token_usage":{}}'));
    insert.run('empty', Bun.zstdCompressSync('null'));
    insert.run('malformed', Bun.zstdCompressSync('{"messages":['));
    insert.run('last', thread);
  }, async file => {
    const original = await Bun.file(file).bytes();
    const warnings: string[] = [];
    const sessions = await databaseSessions('zed', file, undefined, code => warnings.push(code));
    expect(sessions.map(s => [s.id, s.loads.map(load => [load.name, load.at])])).toEqual([
      ['first', [['audit', now + 1]]], ['last', [['audit', now + 1]]],
    ]);
    expect(sessions.map(s => s.tasks[0].loadCount)).toEqual([1, 1]);
    expect(warnings).toEqual(['record-decode', 'record-decode']);
    expect(await Bun.file(file).bytes()).toEqual(original);
  });
});

test('OpenClaw preserves event order and recovers signed archives without reading paths from events', async () => {
  const events = [
    { type: 'session', cwd: '/home/private/app', timestamp: now },
    {
      type: 'message', id: 'm1', parentId: null, timestamp: now, message: {
        role: 'assistant',
        content: [{ type: 'toolCall', id: 'a', name: 'read', arguments: { path } }]
      }
    },
    {
      type: 'message', id: 'm2', parentId: 'm1', timestamp: now + 1, message: {
        role: 'toolResult', toolName: 'read', toolCallId: 'a', isError: false, content: [{ type: 'text', text: instructions }],
      }
    },
  ].map(event => JSON.stringify(event));
  await fixture(db => {
    db.run(`CREATE TABLE transcript_events (session_id TEXT, seq INTEGER, event_json TEXT, event_zstd BLOB, event_utf8_bytes INTEGER);
      CREATE TABLE session_transcript_archives (session_id TEXT, encoding TEXT, archive_blob BLOB, archive_sha256 TEXT);`);
    const insert = db.query("INSERT INTO transcript_events VALUES ('live',?,?,?,?)");
    insert.run(2, null, Bun.zstdCompressSync(events[2]), Buffer.byteLength(events[2]));
    insert.run(0, events[0], null, null);
    insert.run(1, events[1], null, null);
    const archive = Bun.zstdCompressSync(events.join('\n'));
    const digest = createHash('sha256').update(archive).digest('hex');
    const add = db.query("INSERT INTO session_transcript_archives VALUES (?,'zstd',?,?)");
    add.run('first', archive, digest);
    add.run('invalid', archive, '0'.repeat(64));
    add.run('last', archive, digest);
  }, async file => {
    const original = await Bun.file(file).bytes();
    let warnings = 0;
    const sessions = await databaseSessions('openclaw', file, undefined, () => warnings++);
    expect(sessions.map(s => [s.id, s.loads.map(load => [load.name, load.at])])).toEqual([
      ['live', [['audit', now + 1]]], ['first', [['audit', now + 1]]], ['last', [['audit', now + 1]]],
    ]);
    expect(warnings).toBe(1);
    expect(JSON.stringify(sessions)).not.toContain('/home/private');
    expect(await Bun.file(file).bytes()).toEqual(original);
  });
});

test('OpenClaw verifies UTF-8 text archives and retains a proven load without a user message', async () => {
  const header = JSON.stringify({ type: 'session', cwd: '/demo', timestamp: now });
  const event = JSON.stringify({ type: 'skill_loaded', name: 'audit', path, content: 'Review café data', timestamp: now + 1 });
  const archive = `${header}\n${event}`;
  const digest = createHash('sha256').update(Buffer.from(archive, 'utf8')).digest('hex');
  await fixture(db => {
    db.run('CREATE TABLE session_transcript_archives (session_id TEXT, encoding TEXT, archive_blob TEXT, archive_sha256 TEXT)');
    const insert = db.query("INSERT INTO session_transcript_archives VALUES (?,'json',?,?)");
    insert.run('empty', header, null);
    insert.run('invalid', archive + '\n', digest);
    insert.run('valid', archive, digest);
  }, async file => {
    const source = sourceKey('/demo/skills/audit/SKILL.md');
    const warnings: string[] = [];
    const sessions = await databaseSessions('openclaw', file, undefined, code => warnings.push(code), new Map([[sourceKey(path), source]]));
    expect(warnings).toEqual(['archive-digest']);
    expect(sessions).toMatchObject([{ id: 'valid', tasks: [], loads: [{ name: 'audit', source, at: now + 1 }] }]);
  });
});

test('OpenClaw rejects damaged compressed bytes even with a matching digest and keeps malformed lines local', async () => {
  await fixture(db => {
    db.run('CREATE TABLE session_transcript_archives (session_id TEXT, encoding TEXT, archive_blob BLOB, archive_sha256 TEXT)');
    const add = db.query("INSERT INTO session_transcript_archives VALUES (?,'zstd',?,?)");
    const broken = Buffer.from('not compressed');
    const partial = Bun.zstdCompressSync(`${JSON.stringify({ role: 'user', content: prompt, timestamp: now })}\n{broken`);
    for (const [id, blob] of [['broken', broken], ['partial', partial]] as const) {
      add.run(id, blob, createHash('sha256').update(blob).digest('hex'));
    }
  }, async file => {
    const original = await Bun.file(file).bytes();
    let warnings = 0;
    const sessions = await databaseSessions('openclaw', file, undefined, () => warnings++);
    expect(sessions).toMatchObject([{ id: 'partial', incomplete: true, loads: [], tasks: [{ at: now }] }]);
    expect(warnings).toBe(1);

    const controller = new AbortController();
    const reason = new SyntaxError('Stopped');
    await expect(databaseSessions('openclaw', file, controller.signal, () => controller.abort(reason))).rejects.toBe(reason);
    expect(await Bun.file(file).bytes()).toEqual(original);
  });
});

test('OpenClaw still rejects an invalid live stream instead of skipping individual events', async () => {
  await fixture(db => {
    db.run('CREATE TABLE transcript_events (session_id TEXT, event_zstd BLOB, event_utf8_bytes INTEGER)');
    db.run("INSERT INTO transcript_events VALUES ('live',?,1)", [Bun.zstdCompressSync('{}')]);
  }, async file => {
    const original = await Bun.file(file).bytes();
    let warnings = 0;
    await expect(databaseSessions('openclaw', file, undefined, () => warnings++)).rejects.toThrow('Invalid transcript size.');
    expect(warnings).toBe(0);
    expect(await Bun.file(file).bytes()).toEqual(original);
  });
});

test('Copilot indexes turns but file references and prompt text cannot prove a skill load', async () => {
  await fixture(db => {
    db.run(`CREATE TABLE turns (session_id TEXT, turn_index INTEGER, user_message TEXT, assistant_response TEXT, timestamp INTEGER);
      CREATE TABLE session_files (session_id TEXT, file_path TEXT, tool_name TEXT);`);
    db.run("INSERT INTO session_files VALUES ('one',?, 'read')", [path]);
    db.run("INSERT INTO turns VALUES ('one',1,?,?,?)", [`Read ${path}`, instructions, now]);
  }, async file => {
    const [session] = await databaseSessions('copilot', file);
    expect(session.tasks[0].at).toBe(now);
    expect(session.loads).toEqual([]);
  });
});

test('Kiro pairs an earlier ToolUse with a successful ToolUseResults turn', async () => {
  await fixture(db => {
    db.run('CREATE TABLE conversations_v2 (key TEXT, conversation_id TEXT, value TEXT)');
    const history = [
      {
        user: { content: { Prompt: { prompt } } }, assistant: { ToolUse: { tool_uses: [{ id: 'a', name: 'fs_read', args: { path } }] } },
        request_metadata: { request_start_timestamp_ms: now }
      },
      {
        user: { content: { ToolUseResults: [{ tool_use_id: 'a', status: 'Success', content: [{ Text: instructions }] }] } },
        request_metadata: { request_start_timestamp_ms: now + 1 }
      },
    ];
    db.run("INSERT INTO conversations_v2 VALUES ('/home/private/app','one',?)", [JSON.stringify({ history })]);
  }, async file => { await loaded('kiro', file); });
});

test('Crush reads typed tool parts in creation order', async () => {
  await fixture(db => {
    db.run('CREATE TABLE messages (session_id TEXT, role TEXT, parts TEXT, created_at INTEGER)');
    const insert = db.query("INSERT INTO messages VALUES ('one',?,?,?)");
    insert.run('assistant', JSON.stringify([{ type: 'tool_call', data: { ...tool, input: JSON.stringify(tool.input) } }]), now / 1000);
    insert.run('tool', JSON.stringify([{ type: 'tool_result', data: { tool_call_id: 'a', content: instructions, is_error: false } }]), now / 1000);
  }, async file => { await loaded('crush', file); });
});

test('Devin CLI isolates sessions with the same tool call ID and hashes unsafe session IDs', async () => {
  await fixture(db => {
    db.run('CREATE TABLE message_nodes (row_id INTEGER PRIMARY KEY, session_id TEXT, chat_message TEXT, created_at INTEGER)');
    const insert = db.query('INSERT INTO message_nodes VALUES (NULL,?,?,?)');
    for (const id of ['one', '/home/private/two']) {
      insert.run(id, JSON.stringify({ role: 'assistant', tool_calls: [{ id: 'a', function: { name: 'skill', arguments: tool.input } }] }), now / 1000);
    }
    insert.run('one', JSON.stringify({ role: 'tool', tool_call_id: 'a', content: instructions, isError: false }), now / 1000 + 1);
  }, async file => {
    const sessions = await databaseSessions('devin-cli', file);
    expect(sessions.find(s => s.id === 'one')?.loads[0]?.name).toBe('audit');
    expect(sessions.find(s => s.id !== 'one')?.loads).toEqual([]);
    expect(JSON.stringify(sessions)).not.toContain('/home/private');
  });
});

test('Devin Desktop matches ACP calls and completions by ID and position', async () => {
  await fixture(db => {
    db.run(`CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
      CREATE TABLE messages (position INTEGER PRIMARY KEY, kind TEXT, payload TEXT);
      INSERT INTO meta VALUES ('info','{"sessionId":"one"}');`);
    const insert = db.query('INSERT INTO messages VALUES (?,?,?)');
    insert.run(2, 'tool_call_update', JSON.stringify({
      timestamp: now + 1, notification: {
        toolCallId: 't', status: 'completed', content: [{ type: 'content', content: { type: 'text', text: instructions } }],
      }
    }));
    insert.run(1, 'tool_call', JSON.stringify({
      timestamp: now, notification: {
        toolCallId: 't',
        _meta: { 'cognition.ai/inferenceToolName': 'skill' }, rawInput: { command: 'invoke', skill: 'audit' },
      }
    }));
  }, async file => { await loaded('devin-desktop', file); });
});

test('Octofriend reads paired IR nodes, not launch configuration or raw input history', async () => {
  await fixture(db => {
    db.run(`CREATE TABLE trees (id INTEGER, name TEXT, cwd TEXT);
      CREATE TABLE tree_nodes (id INTEGER, tree_id INTEGER, parent_id INTEGER, created_at INTEGER, history_item_id INTEGER);
      CREATE TABLE history_items (id INTEGER, llm_ir_id INTEGER);
      CREATE TABLE llm_irs (id INTEGER, json TEXT);
      INSERT INTO trees VALUES (1,'one','/home/private/project');
      INSERT INTO history_items VALUES (1,1),(2,2);`);
    db.run('INSERT INTO tree_nodes VALUES (1,1,NULL,?,1),(2,1,1,?,2)', [now, now + 1]);
    const call = { type: 'tool-call', name: 'skill', toolCallId: 't', parsed: { arguments: { skillName: 'audit' } } };
    const insert = db.query('INSERT INTO llm_irs VALUES (?,?)');
    insert.run(1, JSON.stringify({ version: 'octo-llm-ir/v1', ir: { role: 'assistant', toolCalls: [call] } }));
    insert.run(2, JSON.stringify({
      version: 'octo-llm-ir/v1', ir: {
        role: 'tool-output', toolCall: call, content: [{ type: 'text', content: instructions }],
      }
    }));
  }, async file => { await loaded('synthetic', file); });
});

test('a thread update alone cannot date a tool result', async () => {
  await fixture(db => {
    db.run('CREATE TABLE threads (id TEXT, data TEXT, updated_at INTEGER)');
    const messages = [{ Agent: { content: [{ ToolUse: tool }], tool_results: { a: { is_error: false, content: instructions } } } }];
    db.run("INSERT INTO threads VALUES ('one',?,?)", [JSON.stringify({ messages }), now]);
  }, async file => {
    const [session] = await databaseSessions('zed', file);
    expect(session.loads).toEqual([]);
    expect(session.incomplete).toBe(true);
  });
});

test('Unsloth reads completed assistant cards, not pending cards or API usage', async () => {
  await fixture(db => {
    db.run('CREATE TABLE chat_messages (thread_id TEXT, role TEXT, content_json TEXT, created_at INTEGER)');
    const card = { type: 'tool-call', toolName: 'read_skill', toolCallId: 'a', args: tool.input };
    const result = `Skill: audit\nResource: SKILL.md\nCharacters: 0-${instructions.length} of ${instructions.length}\n\n${instructions}`;
    db.run("INSERT INTO chat_messages VALUES ('one','assistant',?,?)", [JSON.stringify([
      card, { ...card, toolCallId: 'b', result },
      { ...card, toolCallId: 'c', result: result.replace(`of ${instructions.length}`, 'of 200') },
      { ...card, toolCallId: 'd', args: { name: 'audit', resource: 'README.md' }, result: instructions },
    ]), now]);
  }, async file => { await loaded('unsloth', file); });
});

test('BB ignores started and failed items', async () => {
  await fixture(db => {
    db.run('CREATE TABLE events (thread_id TEXT, sequence INTEGER, type TEXT, data TEXT, created_at INTEGER)');
    const item = { type: 'toolCall', tool: 'Skill', arguments: tool.input, result: instructions };
    const insert = db.query("INSERT INTO events VALUES ('one',?,?,?,?)");
    insert.run(1, 'item/started', JSON.stringify({ item: { ...item, id: 'a', status: 'pending' } }), now);
    insert.run(2, 'item/completed', JSON.stringify({ item: { ...item, id: 'a', status: 'completed' } }), now + 1);
    insert.run(3, 'item/completed', JSON.stringify({ item: { ...item, id: 'b', status: 'failed' } }), now + 2);
  }, async file => { await loaded('bb', file); });
});

// Length-delimited protobuf fields, with the same tags as gemini_coder.Step.
function bytes(key: number, value: string | Buffer) {
  const data = typeof value === 'string' ? Buffer.from(value) : value;
  const tag = key * 8 + 2;
  const prefix = tag > 127 ? [tag % 128 + 128, tag >> 7] : [tag];
  return Buffer.concat([Buffer.from([...prefix, data.length]), data]);
}

test('Antigravity reads completed view_file steps, never canceled steps or generation metadata', async () => {
  await fixture(db => {
    db.run(`CREATE TABLE steps (idx INTEGER, step_type INTEGER, status INTEGER, step_payload BLOB);
      CREATE TABLE trajectory_meta (cascade_id TEXT);
      INSERT INTO trajectory_meta VALUES ('one');`);
    const toolCall = Buffer.concat([bytes(1, 'a'), bytes(2, 'view_file'), bytes(3, JSON.stringify({ AbsolutePath: path }))]);
    const clock = Buffer.from([8, 0x80, 0xe2, 0xcf, 0xaa, 0x06]);
    const step = Buffer.concat([bytes(5, Buffer.concat([bytes(1, clock), bytes(4, toolCall)])), bytes(14, bytes(4, instructions))]);
    db.run('INSERT INTO steps VALUES (1,8,6,?), (2,8,3,?)', [step, step]);
  }, async file => {
    await loaded('antigravity-cli', file);
    await loaded('antigravity-extension', file);
  });
});

test('usage ledgers and views that masquerade as transcript tables are not evidence', async () => {
  await fixture(db => {
    db.run(`CREATE TABLE assistant_usage_events (session_id TEXT, input_tokens INTEGER);
      INSERT INTO assistant_usage_events VALUES ('one',100);
      CREATE TABLE ai_usage_record (model TEXT);
      CREATE TABLE usage_ledger (session_id TEXT);
      CREATE TABLE model_usage (session_id TEXT);
      CREATE VIEW messages AS SELECT 'one' AS session_id, 'user' AS role, 'private' AS content, 123 AS timestamp;`);
  }, async file => {
    for (const agent of ['copilot', 'goose', 'hermes', 'cherrystudio', 'zcode', 'opencode', 'unsloth']) {
      expect(await databaseSessions(agent, file)).toEqual([]);
    }
  });
});

test('corrupt SQLite and cancellation are not reported as empty history', async () => {
  await fixture(db => { db.run('CREATE TABLE sessions (id TEXT)'); }, async file => {
    const reason = new Error('Stopped');
    await expect(databaseSessions('hermes', file, AbortSignal.abort(reason))).rejects.toThrow('Stopped');
    await writeFile(file, 'not a database');
    await expect(databaseSessions('hermes', file)).rejects.toThrow();
  });
});
