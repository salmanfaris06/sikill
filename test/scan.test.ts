import { expect, spyOn, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import * as readers from '../src/files';
import { Inspection } from '../src/inspect';
import { scan } from '../src/scan';
import { buildReport } from '../src/report';

const time = '2026-03-04T10:00:00.000Z';
const secret = 'PRIVAT-xyz-123';

function transcript(path: string, id: string) {
  return [
    { type: 'title', title: secret },
    { type: 'session', id, cwd: '/local/example', version: 3 },
    { type: 'message', id: 'a', parentId: null, message: { role: 'user', content: `Fix bug ${secret}` } },
    {
      type: 'custom_message', id: 'b', parentId: 'a', customType: 'skill-prompt', attribution: 'user',
      details: { path, name: 'debug' }, content: `Instructions: ${secret}`, display: true
    },
    {
      type: 'message', id: 'c', parentId: 'b', message: {
        role: 'assistant', model: 'm',
        content: [{ type: 'text', text: secret }]
      }
    },
  ].map(entry => JSON.stringify({ ...entry, timestamp: time })).join('\n') + '\n';
}

test('scan groups rejected sessions and inventory separately without retaining private input', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sikill-'));
  try {
    const sessions = join(dir, 'sessions');
    const skills = join(dir, 'skills');
    const inspection = new Inspection();
    const options = { sessions, database: join(dir, 'cache.sqlite'), roots: [{ dir: skills, project: null }], inspection };
    const missing = await scan(options);
    expect(missing.warnings).toBe(2);
    expect(missing.diagnostics.map(d => d.code).sort()).toEqual(['missing-directory', 'skill-directory']);
    expect(missing.diagnostics.flatMap(d => inspection.files(d).map(file => file.path)).sort()).toEqual([sessions, skills]);
    await mkdir(sessions);
    await mkdir(join(skills, secret), { recursive: true });
    const skill = join(skills, secret, 'SKILL.md');
    await writeFile(skill, `---\nname: [${secret}\n---\n`);
    for (const id of ['a', 'b']) await writeFile(join(sessions, `${secret}-${id}.jsonl`), JSON.stringify({ type: 'session', id }));
    const result = await scan(options);
    const report = buildReport(result, 7, 'other');
    expect(report.agents).toMatchObject([{ id: 'omp', warnings: 2 }]);
    expect(report.diagnostics).toMatchObject([
      { agent: 'omp', code: 'invalid-header', count: 2 },
      { agent: null, code: 'skill-yaml', count: 1 },
    ]);
    expect(report.warnings).toBe(3);
    const files = inspection.files(report.diagnostics[0]);
    expect(files.map(f => f.path).sort()).toEqual(['a', 'b'].map(id => join(sessions, `${secret}-${id}.jsonl`)));
    expect(files.every(f => !isAbsolute(f.label) && f.reason?.includes('cwd'))).toBe(true);
    expect(inspection.files(report.diagnostics[1])).toMatchObject([{ path: skill, count: 1 }]);
    expect(await scan({ ...options, inspection: undefined })).toEqual(result);
    expect(JSON.stringify(report)).not.toMatch(/PRIVAT|sikill-|SKILL\.md:/);
    expect(await scan(options)).toEqual(result);
    await writeFile(skill, '---\nname: audit\n---\n');
    await writeFile(join(sessions, `${secret}-a.jsonl`), transcript(skill, 'main'));
    const updated = await scan(options);
    expect(updated).toMatchObject({ warnings: 1, diagnostics: [{ code: 'invalid-header', count: 1 }] });
    expect(inspection.files(updated.diagnostics[0]).map(f => f.path)).toEqual([join(sessions, `${secret}-b.jsonl`)]);
    const db = new Database(options.database, { readonly: true });
    try {
      expect(JSON.stringify(db.query('SELECT * FROM cache').all())).not.toMatch(/PRIVAT|sikill-|\.jsonl|SKILL\.md/);
    } finally { db.close(); }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a large import keeps session order and ownership across mixed cache hits, changes and removals', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sikill-'));
  try {
    const root = join(dir, 'sessions');
    await mkdir(root);
    const options = {
      sessions: { pi: { name: 'Pi', sources: [{ dir: root, pattern: /\.jsonl$/ }] } },
      explicit: true, database: join(dir, 'cache.sqlite'), roots: [],
    };
    const files = Array.from({ length: 70 }, (_, i) => join(root, `${i}.jsonl`));
    const skill = '/local/debug/SKILL.md';
    await Promise.all(files.map((file, i) => writeFile(file, transcript(skill, `session-${i}`))));
    const first = await scan(options);
    expect(first.agents).toMatchObject([{ sessions: 70, loads: 70 }]);
    expect(await scan(options)).toEqual(first);

    await writeFile(files[0], transcript(skill, 'replacement'));
    await writeFile(files[35], '{}\n');
    await rm(files[69]);
    const mixed = await scan(options);
    expect(mixed.agents).toMatchObject([{ sessions: 68, loads: 68, warnings: 1 }]);
    expect(mixed.sessions.map(s => s.id)).toContain('pi:replacement');
    expect(mixed).toEqual(await scan({ ...options, database: join(dir, 'fresh.sqlite') }));
    const db = new Database(options.database, { readonly: true });
    try {
      const facts = db.query('SELECT facts FROM cache').all();
      expect(facts).toHaveLength(68);
      expect(JSON.stringify(facts)).not.toMatch(/PRIVAT|pi:|\/local\//);
    } finally { db.close(); }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a cache miss can overlap changes to later snapshots and journals in the same batch', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sikill-'));
  try {
    const root = join(dir, 'sessions');
    await mkdir(root);
    const options = {
      sessions: { jcode: { name: 'Jcode', sources: [{ dir: root, pattern: /\.(json|jsonl)$/ }] } },
      database: join(dir, 'cache.sqlite'), roots: [],
    };
    const snapshot = (id: string) => join(root, `${id}.json`);
    const journal = (id: string) => join(root, `${id}.journal.jsonl`);
    const call = {
      id: 'a', role: 'assistant', timestamp: time,
      content: [{ type: 'tool_use', id: 'r', name: 'Read', input: { path: '/local/skills/debug/SKILL.md' } }]
    };
    const done = {
      id: 'b', role: 'user', timestamp: time,
      content: [{ type: 'tool_result', tool_use_id: 'r', content: 'Instructions' }]
    };
    const body = (id: string, complete = false) => JSON.stringify({ id, messages: complete ? [call, done] : [call] });
    for (const id of ['a', 'b', 'c']) {
      await writeFile(snapshot(id), body(id));
      await writeFile(journal(id), '');
    }
    const warm = await scan(options);
    expect(warm.agents).toMatchObject([{ sessions: 3, loads: 0 }]);
    // Follow actual discovery order, not the filesystem's filename ordering.
    const [first, second, third] = warm.sessions.map(s => s.id.slice('jcode:'.length));
    await writeFile(snapshot(first), body(first, true));
    const parse = readers.fileSession;
    using change = spyOn(readers, 'fileSession').mockImplementationOnce(async (...args) => {
      await writeFile(snapshot(second), body(second, true));
      await writeFile(journal(third), JSON.stringify({ append_messages: [done] }));
      return parse(...args);
    });
    const result = await scan(options);
    expect(result.agents).toMatchObject([{ sessions: 3, files: 6, loads: 3, warnings: 0 }]);
    expect(result).toEqual(await scan({ ...options, database: join(dir, 'fresh.sqlite') }));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('cancelling the final inventory batch does not create a cache', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sikill-'));
  try {
    const database = join(dir, 'cache.sqlite');
    await mkdir(join(dir, 'debug'));
    await writeFile(join(dir, 'debug', 'SKILL.md'), '# Debug');
    const controller = new AbortController();
    const reason = new Error('Stopped');
    const read = readers.skillHeader;
    using cancel = spyOn(readers, 'skillHeader').mockImplementationOnce(async file => {
      const header = read(file);
      controller.abort(reason);
      return header;
    });
    await expect(scan({ sessions: dir, database, roots: [{ dir, project: null }] }, controller.signal)).rejects.toBe(reason);
    expect(await Bun.file(database).exists()).toBe(false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('aliases in one inventory batch share a successful header read', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sikill-'));
  try {
    const skill = join(dir, 'debug');
    await mkdir(skill);
    await writeFile(join(skill, 'SKILL.md'), '---\nname: debug\n---\n');
    await symlink(skill, join(dir, 'alias'), 'junction');
    const read = readers.skillHeader;
    using headers = spyOn(readers, 'skillHeader').mockImplementationOnce(read)
      .mockRejectedValue(Object.assign(new Error('Read failed'), { code: 'EIO' }));
    const result = await scan({ sessions: dir, database: join(dir, 'cache.sqlite'), roots: [{ dir, project: null }] });
    expect(result.inventory).toMatchObject([{ name: 'debug' }]);
    expect(result.warnings).toBe(0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('an alias reload preserves checks until the link points to a different installation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sikill-'));
  try {
    const sessions = join(dir, 'sessions');
    const skills = join(dir, 'skills');
    const options = { sessions, database: join(dir, 'cache.sqlite'), roots: [{ dir: skills, project: null }] };
    await mkdir(sessions);
    for (const folder of ['first', 'second']) {
      await mkdir(join(skills, folder), { recursive: true });
      await writeFile(join(skills, folder, 'SKILL.md'), '---\nname: debug\n---\nInstructions');
    }
    const link = join(skills, 'alias');
    await symlink(join(skills, 'first'), link, 'junction');
    const events = [
      {
        type: 'message', id: 'd', parentId: 'c', message: {
          role: 'assistant', model: 'm',
          content: [{ type: 'toolCall', id: 'check', name: 'bash', arguments: { command: 'bun test' } }]
        }
      },
      {
        type: 'message', id: 'e', parentId: 'd', message: {
          role: 'toolResult', toolCallId: 'check',
          toolName: 'bash', isError: false, content: '1 pass\n0 fail'
        }
      },
      {
        type: 'custom_message', id: 'f', parentId: 'e', customType: 'skill-prompt',
        details: { name: 'debug', path: join(link, 'SKILL.md') }, content: 'Instructions'
      },
    ];
    await writeFile(join(sessions, 'one.jsonl'), transcript(join(skills, 'first', 'SKILL.md'), 'main')
      + events.map(entry => JSON.stringify({ ...entry, timestamp: time })).join('\n'));
    const first = await scan(options);
    const [session] = first.sessions;
    expect(session.loads[0].source).toBe(session.loads[1].source);
    expect(session.tasks).toMatchObject([
      { loadCount: 0 },
      { loadCount: 2, outcomes: { tests: false }, metrics: { checks: 1 } },
    ]);
    expect(await scan(options)).toEqual(first);
    await rm(link);
    await symlink(join(skills, 'second'), link, 'junction');
    const [changed] = (await scan(options)).sessions;
    expect(changed.loads[0].source).not.toBe(changed.loads[1].source);
    expect(changed.tasks[1].outcomes).toEqual({});
    expect(changed.tasks[1].metrics?.checks).toBe(0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('cache excludes private text and keeps local skills and subagents separate across file changes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sikill-'));
  try {
    const sessions = join(dir, 'sessions');
    const database = join(dir, 'stats.sqlite');
    const skills = join(dir, 'skills');
    const options = { sessions, database, roots: [{ dir: skills, project: null }] };
    await mkdir(join(sessions, 'work', 'child'), { recursive: true });
    for (const name of ['debug', 'extra', 'off']) {
      await mkdir(join(skills, name), { recursive: true });
      await writeFile(join(skills, name, 'SKILL.md'), `---\nname: ${name}\nenabled: ${name !== 'off'}\n---\n${secret}`);
    }
    const path = join(skills, 'debug', 'SKILL.md');
    const file = join(sessions, 'work', 'one.jsonl');
    const sub = join(sessions, 'work', 'child', 'agent.jsonl');
    const input = transcript(path, 'main');
    await writeFile(file, input);
    await writeFile(sub, transcript(path, 'sub'));
    const first = await scan(options);
    const report = buildReport(first, 0, null, Date.parse(time));
    expect(report.main[0].refs).toEqual(['main']);
    expect(report.main[0].impact?.metrics.toolCalls).toEqual({ known: 1, total: 0 });
    expect(report.coverage).toMatchObject({ tasks: 1, observed: 0, eligible: 0 });
    expect(JSON.stringify(report)).not.toContain(secret);
    expect(report.subagents[0].refs).toEqual(['sub']);
    expect(report.unused.map(s => s.name)).toEqual(['extra']);
    // Same file and timestamps, but a legacy parser failed to see the skill.
    const old = new Database(database);
    try {
      old.run(`UPDATE cache SET stamp = '5:' || substr(stamp, 3), facts = json_set(facts, '$.loads', json('[]'))`);
    } finally { old.close(true); }
    const reparsed = await scan(options);
    expect(reparsed).toEqual(first);
    expect(await scan(options)).toEqual(reparsed);
    const broken = new Database(database);
    try { broken.run(`UPDATE cache SET facts = '{broken'`); }
    finally { broken.close(true); }
    expect(await scan(options)).toEqual(first);
    expect(await Bun.file(file).text()).toBe(input);
    const db = new Database(database, { readonly: true });
    try {
      const cached = JSON.stringify(db.query('SELECT * FROM cache').all());
      expect(cached).toContain('debug');
      expect(cached).not.toContain(secret);
      expect(cached).not.toContain('/local/');
      expect(cached).not.toContain('sikill-');
    } finally { db.close(); }
    await writeFile(file, transcript(path, 'replacement'));
    await rm(sub);
    expect((await scan(options)).sessions.map(s => s.id)).toEqual(['replacement']);
    await writeFile(file, '{broken');
    expect(await scan(options)).toMatchObject({ sessions: [], warnings: 1 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
