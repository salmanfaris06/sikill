import { expect, test } from 'bun:test';
import { buildReport } from '../src/report';
import type { Load, Session, Snapshot } from '../src/model';

const now = new Date(2026, 4, 15, 12).getTime();
const day = 86_400_000;
const skill = { name: 'review', source: 'global' };
const load: Load = { ...skill, at: now, via: 'read' };

function session(id: string, loads: Load[], bad = false): Session {
  return {
    id, project: 'a', subagent: false, incomplete: false, cost: 1, durationMs: 500,
    loads, tasks: [{ at: now, model: 'm', kind: 'bug', firstLoad: loads.length ? 0 : null, loadCount: loads.length, outcomes: { tests: bad } }]
  };
}

function snapshot(...sessions: Session[]): Snapshot {
  return { sessions, warnings: 0, inventory: [{ ...skill, project: null }] };
}

test('lima pemuatan lintas dua hari, duplikat sesi dan subagen tidak menaikkan peringkat', () => {
  const a = session('a', [{ ...load, at: now - day }, load, load, load, load]);
  const data = snapshot(a, a, { ...session('b', [load]), subagent: true },
    session('c', [{ ...load, source: 'project' }]));
  const report = buildReport(data, 30, null, now);
  expect(report.main[0]).toMatchObject({
    sessions: 1, loads: 5, via: { read: 5 },
    daily: { '2026-05-14': 1, '2026-05-15': 1 }, refs: ['a']
  });
  expect(report.main[1].source).toBe('project');
  expect(report.subagents[0].refs).toEqual(['b']);
  expect(report.activity.total).toBe(6);
  expect(report.activity.sessions.map(s => s.id).sort()).toEqual(['a', 'c']);
  expect(report.activity.daily.slice(-2).map(d => [d.loads, d.sessions])).toEqual([[1, 1], [5, 2]]);
  expect(report.unused).toEqual([]);
  expect(report.cost).toBe(2);
  expect(report.durationMs).toBe(1000);
});

test('peringatan global terpisah dari sesi tidak lengkap dengan pemuatan dalam filter', () => {
  const partial = { ...session('x', [load]), incomplete: true };
  const data = snapshot(partial, partial, { ...partial, id: 'other', project: 'b' },
    { ...partial, id: 'old', loads: [{ ...load, at: now - 9 * day }] },
    { ...partial, id: 'sub', subagent: true });
  data.warnings = 5;
  const report = buildReport(data, 7, 'a', now);
  expect(report).toMatchObject({ warnings: 5, incompleteSessions: 2, mainSessions: 1 });
  expect(report.activity.projects.map(p => p.project)).toEqual(['a']);
  expect(report.activity.total).toBe(1);
});

test('periode memakai hari kalender lokal dan inventaris sesuai proyek', () => {
  const data = snapshot(session('old', [{ ...load, at: now - 30 * day }]),
    { ...session('other', [load]), project: 'b' }, session('future', [{ ...load, at: now + 1 }]));
  data.inventory.push({ name: 'x', source: 'x', project: 'b' });
  for (const days of [7, 30] as const) {
    const report = buildReport(data, days, 'a', now);
    expect(report.main).toEqual([]);
    expect(report.unused.map(item => item.name)).toEqual(['review']);
  }
  for (const days of [90, 0] as const) {
    expect(buildReport(data, days, 'a', now).main[0].refs).toEqual(['old']);
  }
});

test('skill pendamping di luar periode tidak menambah sesi bersama', () => {
  const data = snapshot(session('mix', [load, { ...load, name: 'second', at: now - 20 * day }]));
  expect(buildReport(data, 7, null, now).main[0].shared).toBe(0);
  expect(buildReport(data, 30, null, now).main.map(row => row.shared)).toEqual([1, 1]);
});

test('tugas bersama dipisahkan dari tugas tunggal dan tugas rancu tidak dinilai', () => {
  const mixed = session('mix', [load, { ...load, name: 'second', source: 'other' }]);
  const unclear = session('unclear', [load]);
  unclear.tasks[0].kind = null;
  const data = snapshot(mixed, unclear, session('ok', [load]), { ...session('incomplete', []), incomplete: true });
  const row = buildReport(data, 0, null, now).main[0];
  expect(row).toMatchObject({ shared: 1, sessions: 3, unassessed: 1, review: false });
  expect(row.comparisons.find(c => !c.companions.length)).toMatchObject({
    match: 'unmatched', delta: null, withSkill: { refs: ['ok'] }, baseline: { known: 0 },
  });
  expect(row.comparisons.find(c => c.companions.length)?.withSkill.refs).toEqual(['mix']);
});

test('ambang inklusif 10 tugas dan 20 poin, bukan persentase relatif atau sampel gabungan', () => {
  const data = snapshot();
  for (let i = 0; i < 10; i++) {
    data.sessions.push(session(`with-${i}`, [load], i < 6));
    if (i < 9) data.sessions.push(session(`base-${i}`, [], i < 4));
  }
  const unknown = session('unknown', []);
  unknown.tasks[0].outcomes = {};
  const model = session('other model', []);
  model.tasks[0].model = 'different';
  const kind = session('other kind', []);
  kind.tasks[0].kind = 'feature';
  data.sessions.push(unknown, model, kind, { ...session('other project', []), project: 'b' });
  const before = buildReport(data, 30, null, now).main[0];
  expect(before.review).toBe(false);
  expect(before.impact?.recommendation).toBe('insufficient');
  expect(before.comparisons[0].baseline).toMatchObject({ known: 9, unknown: 1, bad: 4 });
  data.sessions.push(session('tenth', []));
  const after = buildReport(data, 30, null, now).main[0];
  expect(after.review).toBe(true);
  expect(after.impact?.recommendation).toBe('review');
  expect(after.comparisons[0]).toMatchObject({ delta: 20, review: true, indicator: 'tests' });
  data.sessions.push(session('below', [load]));
  const below = buildReport(data, 30, null, now).main[0];
  expect(below.review).toBe(false);
  expect(below.impact?.recommendation).toBe('retain');
});

const helper: Load = { ...load, name: 'helper', source: 'helper-path' };
const third: Load = { ...load, name: 'third', source: 'third-path' };

test('pola rutin memakai 80% sesi utama aktif dan mengikuti filter, bukan total pemuatan', () => {
  const data = snapshot(session('empty', []), { ...session('sub', [load]), subagent: true });
  for (let i = 0; i < 9; i++) data.sessions.push(session(`s${i}`, i < 8 ? [load] : [helper, helper]));
  expect(buildReport(data, 30, null, now).main[0].category).toBeNull();
  data.sessions.push({ ...session('other', [helper]), project: 'b' });
  const report = buildReport(data, 30, null, now);
  expect(report.mainSessions).toBe(10);
  expect(report.main.map(r => r.category)).toEqual(['routine', 'specific']);
  expect(report.subagents[0].category).toBeNull();
  expect(buildReport(data, 30, 'a', now).main[0].category).toBeNull();
  data.sessions.push(session('more', [helper]));
  expect(buildReport(data, 30, null, now).main[0].category).toBe('specific');
});

test('pasangan dan kombinasi lengkap dihitung per tugas tanpa duplikat atau gabungan lintas tugas', () => {
  const one = session('one', [load, helper, third, load, helper, load, third]);
  const task = one.tasks[0];
  one.tasks = [{ ...task, loadCount: 4 }, { ...task, firstLoad: 4, loadCount: 2 }, { ...task, firstLoad: 6, loadCount: 1 }];
  const two = session('two', [third, helper, load]);
  const data = snapshot(one, two, { ...session('sub', [helper, load]), subagent: true });
  const report = buildReport(data, 30, null, now);
  expect(report.pairs.map(p => p.tasks)).toEqual([3, 2, 2]);
  expect(report.pairs[0].refs).toEqual(['one', 'two']);
  expect(report.combinations.map(c => [c.skills.length, c.tasks])).toEqual([[3, 2], [2, 1]]);
  const split = session('split', [load, helper]);
  split.tasks = [{ ...task, loadCount: 1 }, { ...task, firstLoad: 1, loadCount: 1 }];
  expect(buildReport(snapshot(split), 30, null, now).pairs).toEqual([]);
  const boundary = session('old', [{ ...load, at: now - 8 * day }, helper, third]);
  expect(buildReport(snapshot(boundary), 7, null, now).pairs).toEqual([]);
});

test('A+B lawan A dapat memicu tinjauan B, tetapi A+B lawan tanpa skill tidak', () => {
  const data = snapshot();
  for (let i = 0; i < 10; i++) {
    data.sessions.push(session(`both-${i}`, [helper, load], i < 4), session(`a-${i}`, [load], i < 2), session(`empty-${i}`, []));
  }
  const report = buildReport(data, 30, null, now);
  const b = report.main.find(r => r.name === helper.name)!;
  expect(b.review).toBe(true);
  expect(b.comparisons.find(c => c.match === 'exact')).toMatchObject({
    companions: [skill], controlSkills: [skill], delta: 20, review: true, baseline: { known: 10 },
  });
  expect(b.comparisons.find(c => c.match === 'similar')).toMatchObject({ delta: 40, review: false });
  expect(report.pairs[0].hasRoutine).toBe(true);
  expect(report.pairs[0].evidence).toMatchObject({ tasks: 10, observed: 10, outcomes: { tests: { known: 10, bad: 4 } } });
  expect(report.combinations[0].contrasts).toEqual([{
    omitted: { name: 'helper', source: 'helper-path' }, model: 'm', kind: 'bug', project: 'a', indicator: 'tests',
    withSkill: { known: 10, bad: 4 }, baseline: { known: 10, bad: 2 }, delta: 20,
  }]);
});

test('perbedaan rutin saja bersifat eksploratif, perbedaan spesifik tidak boleh menjadi pembanding', () => {
  const data = snapshot();
  for (let i = 0; i < 10; i++) {
    data.sessions.push(session(`both-${i}`, [load, helper], true), session(`none-${i}`, []), session(`other-${i}`, [third]));
  }
  for (let i = 0; i < 30; i++) data.sessions.push({ ...session(`routine-${i}`, [load]), project: 'other' });
  const b = buildReport(data, 30, null, now).main.find(r => r.name === helper.name)!;
  expect(b.review).toBe(false);
  expect(b.comparisons).toHaveLength(1);
  expect(b.comparisons[0]).toMatchObject({ match: 'similar', delta: 100, controlSkills: [], review: false });
});

test('bukti deskriptif terpisah dari tugas yang bisa dibandingkan dan metrik yang hilang', () => {
  const repeated = session('repeat', [load, load, helper]);
  repeated.tasks[0].metrics = { tokens: 432, cost: 0, durationMs: null, toolCalls: 3, checks: 2, retries: 1, recoveries: 1 };
  repeated.tasks[0].outcomes = { tests: false, build: true };
  const unknown = session('unknown', [load, helper]);
  unknown.tasks[0].outcomes = {};
  const mixed = session('mixed', [load, helper], true);
  mixed.tasks[0].kind = null;
  const incomplete = { ...repeated, incomplete: true, id: 'broken' };
  const data = snapshot(repeated, repeated, unknown, mixed, incomplete,
    { ...repeated, subagent: true, id: 'sub' }, { ...repeated, id: 'other', project: 'b' });
  const report = buildReport(data, 30, 'a', now);
  const summary = {
    tasks: 4, observed: 2, incomplete: 1,
    outcomes: { tests: { known: 2, bad: 1 }, build: { known: 1, bad: 1 } },
  };
  for (const row of report.main) {
    expect(row.impact).toMatchObject({
      ...summary, eligible: 1, recommendation: 'insufficient', exploratory: [],
      metrics: {
        tokens: { total: 432, known: 1 }, cost: { total: 0, known: 1 }, durationMs: { total: 0, known: 0 },
        toolCalls: { total: 3, known: 1 }, retries: { total: 1, known: 1 }, recoveries: { total: 1, known: 1 },
      },
    });
    expect(row.unassessed).toBe(3);
  }
  expect(report.coverage).toEqual({ ...summary, eligible: 1 });
  expect(report.pairs[0].evidence).toEqual(summary);
  expect(report.combinations[0].evidence).toEqual(summary);
  expect(report.subagents[0].impact).toBeUndefined();
});

test('eksplorasi menggabungkan pendamping berbeda tetapi tidak mencampur proyek, jenis, model dan indikator', () => {
  const data = snapshot(session('ah', [load, helper], true), session('at', [load, third]),
    session('both', [helper, third]), session('baseline', [third]), session('no-test', [helper]));
  data.sessions[4].tasks[0].outcomes = { lint: true };
  for (const key of ['model', 'kind', 'project']) {
    const extra = session(key, [third], true);
    if (key === 'project') extra.project = 'different';
    if (key === 'model') extra.tasks[0].model = 'different';
    if (key === 'kind') extra.tasks[0].kind = 'review';
    data.sessions.push(extra);
  }
  const row = buildReport(data, 30, null, now).main.find(r => r.name === 'review')!;
  expect(row.impact?.exploratory).toEqual([{
    project: 'a', kind: 'bug', model: 'm', indicator: 'tests', withSkill: { known: 2, bad: 1 },
    baseline: { known: 2, bad: 0 }, delta: 50,
  }]);
  expect(row.review).toBe(false);
  expect(row.impact?.recommendation).toBe('insufficient');
});

test('indikasi eksploratif besar tidak memicu rekomendasi dari pembanding tak setara', () => {
  const data = snapshot();
  for (let i = 0; i < 12; i++) {
    data.sessions.push(session(`a${i}`, [load, helper], true), session(`b${i}`, [third]));
  }
  const report = buildReport(data, 30, null, now);
  expect(report.main.every(row => !row.review && row.impact?.recommendation === 'insufficient')).toBe(true);
  expect(report.main.find(row => row.name === skill.name)?.impact?.exploratory[0].delta).toBe(100);
});

test('prioritas perbaikan perlu sinyal setara berulang pada indikator sama di proyek berbeda', () => {
  const data = snapshot();
  for (const project of ['a', 'b']) {
    for (let i = 0; i < 10; i++) {
      for (const withSkill of [true, false]) {
        const item = session(`${project}-${withSkill}-${i}`, withSkill ? [load] : [], withSkill);
        item.project = project;
        if (project === 'b') item.tasks[0].outcomes = { lint: withSkill };
        data.sessions.push(item);
      }
    }
  }
  expect(buildReport(data, 30, null, now).main[0].impact?.recommendation).toBe('review');
  for (const s of data.sessions) if (s.project === 'b') s.tasks[0].outcomes = { tests: !!s.loads.length };
  expect(buildReport(data, 30, null, now).main[0].impact?.recommendation).toBe('improve');
  expect(buildReport(data, 30, 'a', now).main[0].impact?.recommendation).toBe('review');
});

test('pemuatan di luar tugas tetap muncul tanpa menyiratkan hasil nol atau membuat tugas semu', () => {
  const orphan = session('orphan', [load]);
  orphan.tasks = [];
  const row = buildReport(snapshot(orphan), 30, null, now).main[0];
  expect(row.impact).toMatchObject({ tasks: 0, observed: 0, eligible: 0, recommendation: 'insufficient', outcomes: {} });
});
