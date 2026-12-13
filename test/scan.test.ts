import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
      old.run(`UPDATE cache SET stamp = '4:' || substr(stamp, 3), facts = json_set(facts, '$.loads', json('[]'))`);
    } finally { old.close(true); }
    const reparsed = await scan(options);
    expect(reparsed).toEqual(first);
    expect(await scan(options)).toEqual(reparsed);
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
