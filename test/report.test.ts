import { expect, test } from 'bun:test';
import { buildReport } from '../src/report';
import { scanIssues } from '../src/diagnostics';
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
  return { sessions, warnings: 0, diagnostics: [], inventory: [{ ...skill, project: null }] };
}

test('five loads over two days, duplicate sessions and subagents do not inflate ranking', () => {
  const a = session('a', [{ ...load, at: now - day }, load, load, load, load]);
  const data = snapshot(a, a, { ...session('b', [load]), subagent: true },
    session('c', [{ ...load, source: 'project' }]));
  const report = buildReport(data, 30, null, now);
  expect(report.main).toHaveLength(1);
  expect(report.main[0]).toMatchObject({
    sessions: 2, loads: 6, via: { read: 6 },
    daily: { '2026-05-14': 1, '2026-05-15': 2 }, refs: ['a', 'c'],
    sources: [{ source: 'global', loads: 5, sessions: 1 }, { source: 'project', loads: 1, sessions: 1 }],
  });
  expect(report.subagents[0].refs).toEqual(['b']);
  expect(report.activity.total).toBe(6);
  expect(report.activity.sessions.map(s => s.id).sort()).toEqual(['a', 'c']);
  expect(report.activity.daily.slice(-2).map(d => [d.loads, d.sessions])).toEqual([[1, 1], [5, 2]]);
  expect(report.unused).toEqual([]);
  expect(report.cost).toBe(2);
  expect(report.durationMs).toBe(1000);
});

test('separate global warnings from incomplete sessions with matching loads', () => {
  const partial = { ...session('x', [load]), incomplete: true };
  const data = snapshot(partial, partial, { ...partial, id: 'other', project: 'b' },
    { ...partial, id: 'old', loads: [{ ...load, at: now - 9 * day }] },
    { ...partial, id: 'sub', subagent: true });
  data.warnings = 5;
  data.diagnostics.push({ agent: 'omp', code: 'invalid-header', count: 5, ...scanIssues['invalid-header'] });
  const report = buildReport(data, 7, 'a', now);
  expect(report.diagnostics).toEqual(data.diagnostics);
  expect(report).toMatchObject({ warnings: 5, incompleteSessions: 2, mainSessions: 1 });
  expect(report.activity.projects.map(p => p.project)).toEqual(['a']);
  expect(report.activity.total).toBe(1);
});

test('periods use local calendar days and inventory follows the project filter', () => {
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

test('companion skills outside the period do not increase shared sessions', () => {
  const data = snapshot(session('mix', [load, { ...load, name: 'second', at: now - 20 * day }]));
  expect(buildReport(data, 7, null, now).main[0].shared).toBe(0);
  expect(buildReport(data, 30, null, now).main.map(row => row.shared)).toEqual([1, 1]);
});

test('separate multi-skill tasks from single-skill tasks and skip ambiguous tasks', () => {
  const mixed = session('mix', [load, { ...load, name: 'second', source: 'other' }]);
  const unclear = session('unclear', [load]);
  unclear.tasks[0].kind = null;
  const data = snapshot(mixed, unclear, session('ok', [load]), { ...session('incomplete', []), incomplete: true });
  const row = buildReport(data, 0, null, now).main[0];
  expect(row).toMatchObject({ shared: 1, sessions: 3, unassessed: 1, review: false });
  expect(row.sources[0].comparisons.find(c => !c.companions.length)).toMatchObject({
    match: 'unmatched', delta: null, withSkill: { refs: ['ok'] }, baseline: { known: 0 },
  });
  expect(row.sources[0].comparisons.find(c => c.companions.length)?.withSkill.refs).toEqual(['mix']);
});

test('unknown outcomes cannot supply the tenth measurement on either side of an exact match', () => {
  for (const missingWithSkill of [true, false]) {
    const data = snapshot();
    for (let i = 0; i < 10; i++) {
      const withSkill = session(`with-${i}`, [load], true);
      const baseline = session(`base-${i}`, []);
      if (i === 9) (missingWithSkill ? withSkill : baseline).tasks[0].outcomes = {};
      data.sessions.push(withSkill, baseline);
    }
    const row = buildReport(data, 30, null, now).main[0];
    expect(row.sources[0].comparisons[0]).toMatchObject({ match: 'exact', delta: 100, review: false });
    expect(row.impact?.recommendation).toBe('insufficient');
  }
});

test('apply inclusive thresholds of 10 tasks per group and 20 percentage points', () => {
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
  data.sessions.push(unknown, model, kind, { ...session('other project', []), project: 'b' },
    { ...session('other agent', []), agent: 'codex' });
  const before = buildReport(data, 30, null, now).main[0];
  expect(before.review).toBe(false);
  expect(before.impact?.recommendation).toBe('insufficient');
  expect(before.sources[0].comparisons[0].baseline).toMatchObject({ known: 9, unknown: 1, bad: 4 });
  data.sessions.push(session('tenth', []));
  const after = buildReport(data, 30, null, now).main[0];
  expect(after.review).toBe(true);
  expect(after.impact?.recommendation).toBe('review');
  expect(after.sources[0].comparisons[0]).toMatchObject({ delta: 20, review: true, indicator: 'tests' });
  data.sessions.push(session('below', [load]));
  const below = buildReport(data, 30, null, now).main[0];
  expect(below.review).toBe(false);
  expect(below.impact?.recommendation).toBe('retain');
});

const helper: Load = { ...load, name: 'helper', source: 'helper-path' };
const third: Load = { ...load, name: 'third', source: 'third-path' };

test('routine skills use 80% of filtered active main sessions rather than load counts', () => {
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

test('count unique pairs and full combinations within each task', () => {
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

test('Patterns counts a name once per task and keeps only sources that contributed to each set', () => {
  const local = { ...load, source: 'project' };
  const one = session('one', [load, local, helper, helper, local, helper], true);
  const task = one.tasks[0];
  one.tasks = [{ ...task, loadCount: 4 }, { ...task, firstLoad: 4, loadCount: 2, outcomes: {} }];
  const two = session('two', [third, helper, { ...load, source: '?' }]);
  const report = buildReport(snapshot(one, two, session('solo', [load, local])), 30, null, now);
  expect(report.pairs.map(p => p.tasks)).toEqual([3, 1, 1]);
  expect(report.pairs[0]).toMatchObject({
    skills: [{ name: 'helper', sources: ['helper-path'] }, { name: 'review', sources: ['global', 'project', '?'] }],
    refs: ['one', 'two'], evidence: { tasks: 3, observed: 2, outcomes: { tests: { known: 2, bad: 1 } } },
  });
  expect(report.combinations.map(c => c.tasks)).toEqual([2, 1]);
  expect(report.combinations[0]).toMatchObject({
    skills: [{ name: 'helper', sources: ['helper-path'] }, { name: 'review', sources: ['global', 'project'] }],
    refs: ['one'], evidence: { tasks: 2, observed: 1, outcomes: { tests: { known: 1, bad: 1 } } },
  });
  expect(report.combinations[1].skills[1]).toEqual({ name: 'review', sources: ['?'] });
  const review = report.main.find(r => r.name === 'review')!;
  expect(review.impact).toMatchObject({ tasks: 4, observed: 3 });
  expect(Object.fromEntries(review.sources.map(s => [s.source, s.evidence?.tasks]))).toEqual({
    project: 3, global: 2, '?': 1,
  });
});

test('routine names require eight distinct active sessions out of ten, even across installations', () => {
  const local = { ...load, source: 'project' };
  const data = snapshot(session('both', [load, local, helper]));
  for (let i = 1; i < 10; i++) data.sessions.push(session(String(i), [i < 4 ? load : i < 7 ? local : third]));
  expect(buildReport(data, 30, null, now).pairs[0].hasRoutine).toBe(false);
  data.sessions[7] = session('7', [local]);
  const report = buildReport(data, 30, null, now);
  const review = report.main.find(r => r.name === 'review')!;
  expect(review.category).toBe('routine');
  expect(review.sources.map(s => s.category)).toEqual(['specific', 'specific']);
  expect(report.pairs[0].hasRoutine).toBe(true);
  expect(report.combinations[0].hasRoutine).toBe(true);
});

test('merged combinations keep exact contrasts separate for each companion installation', () => {
  const local = { ...load, source: 'project' };
  const report = buildReport(snapshot(session('a', [load, helper], true), session('b', [local, helper]),
    session('c', [load]), session('d', [local], true)), 30, null, now);
  expect(report.combinations).toHaveLength(1);
  expect(report.combinations[0].contrasts?.map(c => [c.companions[0].source, c.delta])).toEqual([
    ['global', 100], ['project', -100],
  ]);
});

test('A+B versus A can flag B for review, but A+B versus no skills cannot', () => {
  const data = snapshot();
  for (let i = 0; i < 10; i++) {
    data.sessions.push(session(`both-${i}`, [helper, load], i < 4), session(`a-${i}`, [load], i < 2), session(`empty-${i}`, []));
  }
  const report = buildReport(data, 30, null, now);
  const b = report.main.find(r => r.name === helper.name)!;
  expect(b.review).toBe(true);
  expect(b.sources[0].comparisons.find(c => c.match === 'exact')).toMatchObject({
    companions: [skill], controlSkills: [skill], delta: 20, review: true, baseline: { known: 10 },
  });
  expect(b.sources[0].comparisons.find(c => c.match === 'similar')).toMatchObject({ delta: 40, review: false });
  expect(report.pairs[0].hasRoutine).toBe(true);
  expect(report.pairs[0].evidence).toMatchObject({ tasks: 10, observed: 10, outcomes: { tests: { known: 10, bad: 4 } } });
  expect(report.combinations[0].contrasts).toEqual([{
    omitted: { name: 'helper', source: 'helper-path' }, companions: [skill], model: 'm', kind: 'bug', project: 'a', indicator: 'tests',
    withSkill: { known: 10, bad: 4 }, baseline: { known: 10, bad: 2 }, delta: 20,
  }]);
});

test('only routine skill differences qualify for similar comparisons', () => {
  const data = snapshot();
  for (let i = 0; i < 10; i++) {
    data.sessions.push(session(`both-${i}`, [load, helper], true), session(`none-${i}`, []), session(`other-${i}`, [third]));
  }
  for (let i = 0; i < 30; i++) data.sessions.push({ ...session(`routine-${i}`, [load]), project: 'other' });
  const b = buildReport(data, 30, null, now).main.find(r => r.name === helper.name)!;
  expect(b.review).toBe(false);
  expect(b.impact?.recommendation).toBe('insufficient');
  expect(b.sources[0].comparisons).toHaveLength(1);
  expect(b.sources[0].comparisons[0]).toMatchObject({ match: 'similar', delta: 100, controlSkills: [], review: false });
});

test('separate descriptive evidence from comparable tasks and missing metrics', () => {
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
      ...summary, eligible: 1, recommendation: 'insufficient',
      metrics: {
        tokens: { total: 432, known: 1 }, cost: { total: 0, known: 1 }, durationMs: { total: 0, known: 0 },
        toolCalls: { total: 3, known: 1 }, retries: { total: 1, known: 1 }, recoveries: { total: 1, known: 1 },
      },
    });
    expect(row.unassessed).toBe(3);
    expect(row.sources[0].exploratory).toEqual([]);
  }
  expect(report.coverage).toEqual({ ...summary, eligible: 1 });
  expect(report.pairs[0].evidence).toEqual(summary);
  expect(report.combinations[0].evidence).toEqual(summary);
  expect(report.subagents[0].impact).toBeUndefined();
});

test('exploratory comparisons pool companions but keep projects, task types, models and indicators separate', () => {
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
  expect(row.sources[0].exploratory).toEqual([{
    project: 'a', kind: 'bug', model: 'm', indicator: 'tests', withSkill: { known: 2, bad: 1 },
    baseline: { known: 2, bad: 0 }, delta: 50,
  }]);
  expect(row.review).toBe(false);
  expect(row.impact?.recommendation).toBe('insufficient');
});

test('large exploratory differences cannot trigger recommendations without an exact match', () => {
  const data = snapshot();
  for (let i = 0; i < 12; i++) {
    data.sessions.push(session(`a${i}`, [load, helper], true), session(`b${i}`, [third]));
  }
  const report = buildReport(data, 30, null, now);
  expect(report.main.every(row => !row.review && row.impact?.recommendation === 'insufficient')).toBe(true);
  expect(report.main.find(row => row.name === skill.name)?.sources[0].exploratory[0].delta).toBe(100);
});

test('prioritize fixes only when the same matched indicator triggers in multiple projects', () => {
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

test('overlapping sources share one daily session and one task metric, not a companion', () => {
  const same = session('same', [load, { ...load, source: '?', via: 'command' }, load], true);
  same.tasks[0].metrics = { tokens: 120, cost: 0, durationMs: 50, toolCalls: 2, checks: 1, retries: 0, recoveries: 0 };
  const sub = { ...same, subagent: true, id: 'sub' };
  const report = buildReport(snapshot(same, sub), 30, null, now);
  for (const rows of [report.main, report.subagents]) {
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      sessions: 1, loads: 3, shared: 0, via: { command: 1, read: 2 }, daily: { '2026-05-15': 1 },
      sources: [{ source: 'global', loads: 2, sessions: 1 }, { source: '?', loads: 1, sessions: 1 }],
    });
  }
  expect(report.main[0].impact).toMatchObject({
    tasks: 1, observed: 1, eligible: 1, outcomes: { tests: { known: 1, bad: 1 } },
    metrics: { tokens: { total: 120, known: 1 }, toolCalls: { total: 2, known: 1 } },
  });
  expect(report.subagents[0].impact).toBeUndefined();
  expect(report.subagents[0].sources[0].evidence).toBeUndefined();
});

test('neither sample thresholds nor cross-project signals pool different installations', () => {
  const data = snapshot();
  for (let i = 0; i < 10; i++) {
    data.sessions.push(session(`a-${i}`, [{ ...load, source: i < 5 ? 'global' : 'local' }], true), session(`base-${i}`, []));
  }
  const split = buildReport(data, 30, null, now).main[0];
  expect(split.impact).toMatchObject({ observed: 10, recommendation: 'insufficient' });
  expect(split.review).toBe(false);
  for (let i = 0; i < 10; i++) {
    if (i < 5) data.sessions.push(session(`more-${i}`, [load], true));
    data.sessions.push({ ...session(`b-${i}`, [{ ...load, source: 'local' }], true), project: 'b' },
      { ...session(`control-${i}`, []), project: 'b' });
  }
  const reviewed = buildReport(data, 30, null, now).main[0];
  expect(reviewed.impact?.recommendation).toBe('review');
  expect(reviewed.sources.map(s => s.recommendation)).toEqual(['review', 'review']);
  for (let i = 0; i < 10; i++) data.sessions.push({ ...session(`global-${i}`, [load], true), project: 'b' });
  const prioritized = buildReport(data, 30, null, now).main[0];
  expect(prioritized.impact?.recommendation).toBe('improve');
  expect(prioritized.sources[0]).toMatchObject({ source: 'global', recommendation: 'improve' });
});

test('show loads outside tasks without inferring zero outcomes or inventing tasks', () => {
  const orphan = session('orphan', [load]);
  orphan.tasks = [];
  const row = buildReport(snapshot(orphan), 30, null, now).main[0];
  expect(row.impact).toMatchObject({ tasks: 0, observed: 0, eligible: 0, recommendation: 'insufficient', outcomes: {} });
});
