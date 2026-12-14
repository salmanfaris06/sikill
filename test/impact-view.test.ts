import { expect, test } from 'bun:test';
import { combinationEvidence, impactDetails, impactLine } from '../src/impact-view';
import type { Comparison, Exploratory, Row, SkillImpact } from '../src/model';

const missing = { total: 0, known: 0 };
const empty: SkillImpact = {
  tasks: 0, incomplete: 0, observed: 0, eligible: 0, outcomes: {}, recommendation: 'insufficient',
  metrics: {
    tokens: missing, cost: missing, durationMs: missing, toolCalls: missing,
    checks: missing, retries: missing, recoveries: missing,
  },
};
const row: Row = {
  name: 'review', category: null, sessions: 1, shared: 0, loads: 3, unassessed: 0,
  via: { command: 0, read: 3, autoload: 0, unknown: 0 }, daily: {}, refs: ['private-session'],
  sources: [{ name: 'review', source: '?', category: null, sessions: 1, loads: 3, comparisons: [], exploratory: [] }], review: false,
};

function measured(data: SkillImpact, comparisons: Comparison[] = [], exploratory: Exploratory[] = []): Row {
  return {
    ...row, impact: data, review: comparisons.some(c => c.review),
    sources: [{ ...row.sources[0], evidence: data, recommendation: data.recommendation, comparisons, exploratory }],
  };
}
const impact: SkillImpact = {
  ...empty, tasks: 5, observed: 3, incomplete: 1, eligible: 2,
  outcomes: { testCommand: { bad: 0, known: 3 }, tests: { bad: 1, known: 2 } },
  metrics: {
    tokens: { total: 120, known: 2 }, cost: { total: 0, known: 1 }, durationMs: missing,
    toolCalls: { total: 12, known: 4 }, checks: { total: 6, known: 4 },
    retries: { total: 2, known: 4 }, recoveries: { total: 1, known: 4 },
  },
};

function details(entry: Row) {
  return [...impactDetails(entry, 140)].map(line => line.text).join('\n');
}

test('empty outcomes and unavailable data do not imply a zero failure rate', () => {
  expect(details(row)).toContain('Impact data unavailable');
  const entry = measured(empty);
  expect(impactLine(80, entry).text).toMatch(/0\/0\s+—\s+○ Gather evidence/);
  const text = details(entry);
  expect(text).toMatch(/Tokens\s+not measured \(n=0\)/);
  expect(text).toContain('No indicator has measurements in both groups');
  expect(text).not.toMatch(/NaN|Infinity|0%|private-session/);
});

test('coverage counts tasks rather than loads or indicators', () => {
  const text = combinationEvidence(impact, 100).map(line => line.text).join('\n');
  expect(text).toContain('3/5 tasks (60%)');
  expect(text).toMatch(/Unknown outcomes\s+2 tasks/);
  expect(text).toMatch(/From incomplete sessions\s+1/);
  expect(text).toMatch(/Test command\s+0\/3 \(0%\) · 2 unknown/);
  expect(text).toMatch(/Test results\s+1\/2 \(50%\) · 3 unknown/);
  expect(text).not.toContain('Recommendation');
});

test('each average uses its own measured task count and distinguishes zero from missing data', () => {
  const text = details(measured(impact)).replace(/ +/g, ' ');
  expect(text).toContain('Tokens 60 (n=2)');
  expect(text).toContain('Estimated cost USD 0.00 (n=1)');
  expect(text).toContain('Duration not measured (n=0)');
  expect(text).toContain('Completed 1.5 (n=4) · total 6');
  expect(text).toContain('Retried after failure 0.5 (n=4) · total 2');
  expect(text).toContain('Passed after failure 0.25 (n=4) · total 1');
});

const context = { project: 'demo', kind: 'review', model: 'model-a', indicator: 'tests' as const };
const comparison: Comparison = {
  ...context, match: 'exact', companions: [], controlSkills: [],
  withSkill: { bad: 3, known: 10, unknown: 0, refs: ['private-session'] },
  baseline: { bad: 2, known: 20, unknown: 1, refs: [] }, delta: 20, review: true,
};

test('Gather evidence explains the first gap for the selected skill only', () => {
  const noMatch = 'No exact comparison recorded. Companion skills must match.';
  const similar: Comparison = { ...comparison, match: 'similar', review: false, baseline: { ...comparison.baseline, known: 10 } };
  const exploratory = [{ ...context, withSkill: { known: 12, bad: 12 }, baseline: { known: 12, bad: 0 }, delta: 100 }];
  const cases: [SkillImpact, Comparison[], string][] = [
    [empty, [], 'No qualifying tasks with this skill in this selection.'],
    [{ ...empty, tasks: 3, incomplete: 2 }, [], 'No measured outcomes. 2 tasks came from incomplete sessions.'],
    [{ ...empty, tasks: 1, incomplete: 1 }, [], 'No measured outcomes. 1 task came from incomplete sessions.'],
    [{ ...empty, tasks: 1 }, [], 'No measured outcomes.'],
    [{ ...impact, eligible: 0 }, [], 'No measured tasks have all grouping details.'],
    [impact, [], noMatch],
    [impact, [similar], noMatch],
  ];
  for (const width of [34, 78]) {
    for (const [data, comparisons, reason] of cases) {
      const lines = [...impactDetails(measured(data, comparisons, exploratory), width)];
      const opening = lines.map(l => l.text).join(' ').split('Sources')[0].trim();
      expect(opening).toBe(`○ Gather evidence ${reason}`);
    }
  }
});

test('Gather evidence uses the nearest exact sample without pooling, counting unknowns or breaking ties by rate', () => {
  function exact(project: string, a: number, b: number): Comparison {
    return {
      ...comparison, project, review: false, companions: [{ name: 'helper', source: 'local' }],
      withSkill: { ...comparison.withSkill, known: a }, baseline: { ...comparison.baseline, known: b },
      delta: 100 * (3 / a - 2 / b),
    };
  }
  const cases: [Comparison[], string, number, number][] = [
    [[exact('a', 7, 8)], 'a', 7, 8],
    [[exact('a', 10, 9)], 'a', 10, 9],
    [[exact('a', 5, 10), exact('b', 5, 10)], 'a', 5, 10],
    [[exact('a', 13, 7), exact('b', 9, 9)], 'b', 9, 9],
    [[exact('a', 10, 8), exact('b', 9, 9)], 'a', 10, 8],
  ];
  for (const width of [34, 78]) {
    for (const [comparisons, project, a, b] of cases) {
      const similar: Comparison = { ...exact('ignore', 10, 10), match: 'similar' };
      const lines = [...impactDetails(measured(impact, [similar, ...comparisons]), width)];
      const text = lines.map(l => l.text).join(' ');
      const opening = text.split('Sources')[0];
      expect(opening).toContain(`○ Gather evidence Exact · Test results · ${project}`);
      expect(opening).toContain(`Measured: ${a} with, ${b} without. Need 10 each.`);
      expect(opening).toContain('Review · model-a · omp');
      expect(opening).toContain('Companion skills: helper (local)');
      expect(opening.match(/Measured:/g)).toHaveLength(1);
      expect(text).not.toContain('private-session');
      expect(lines.every(l => Bun.stringWidth(l.text) <= width)).toBe(true);
    }
    for (const review of [false, true]) {
      const c = exact('a', 10, 10);
      c.withSkill.bad = review ? 6 : 5;
      c.baseline.bad = 4;
      c.review = review;
      c.delta = review ? 20 : 10;
      const data: SkillImpact = { ...impact, recommendation: review ? 'review' : 'retain' };
      const text = [...impactDetails(measured(data, [c]), width)].map(l => l.text).join(' ');
      expect(text).toContain(review ? '! Review' : 'Keep for now');
      expect(text).not.toMatch(/Gather evidence|Need 10 each/);
    }
  }
});

test('differences subtract the rate without the skill and separate exploratory from exact comparisons', () => {
  const text = details(measured({
    ...empty, tasks: 10, observed: 10, eligible: 10, outcomes: { tests: comparison.withSkill }, recommendation: 'review',
  }, [comparison], [{ ...context, withSkill: { bad: 3, known: 10 }, baseline: { bad: 12, known: 30 }, delta: -10 }]));
  const opening = text.split('Observed outcomes')[0];
  expect(opening).toContain('! Review');
  expect(opening).toContain('Exact · Test results');
  expect(opening).toContain('With skill: 3/10 (30%) · Without skill: 2/20 (10%)');
  expect(opening).toContain('+20 percentage points · Project: demo');
  expect(text.indexOf('+20 percentage points')).toBeLessThan(text.indexOf('Averages per task'));
  expect(text.indexOf('+20 percentage points')).toBeLessThan(text.indexOf('-10 percentage points'));
  expect(text.indexOf('! Needs review · Exact')).toBeLessThan(text.indexOf('Exploratory · Test results'));
  expect(text).toContain('This does not prove causation');
  expect(text).toContain('Exploratory · Test results · demo');
  expect(text).toContain('Without skill: 12/30 (40%)');
  expect(text).toContain('Difference in adverse outcome rates: -10 percentage points');
  expect(text).toContain('! Needs review · Exact · Test results · demo');
  expect(text).toContain('With skill: 3/10 (30%)');
  expect(text).toContain('Without skill: 2/20 (10%) · 1 unknown');
  expect(text).toContain('Difference in adverse outcome rates: +20 percentage points');
  expect(text).not.toContain('private-session');
});

test('Prioritize fixes opens with separate evidence for the same indicator in two distinct projects', () => {
  const project = '文'.repeat(44) + '#11111111';
  const entry: Row = {
    ...measured({ ...impact, recommendation: 'improve' }, [
      { ...comparison, indicator: 'lint', project: 'other' },
      { ...comparison, project },
      { ...comparison, project, model: 'model-b', withSkill: { ...comparison.withSkill, bad: 9 }, delta: 80 },
      { ...comparison, project: 'second', withSkill: { ...comparison.withSkill, bad: 5 }, delta: 40 },
    ]),
    name: '文'.repeat(60),
  };
  const text = details(entry);
  const opening = text.split('Observed outcomes')[0];
  expect(opening).toContain('Prioritize fixes');
  expect(opening.match(/Exact · Test results/g)).toHaveLength(2);
  expect(opening).toContain(`+20 percentage points · Project: ${project}`);
  expect(opening).toContain('+40 percentage points · Project: second');
  expect(opening).toContain('With skill: 5/10 (50%) · Without skill: 2/20 (10%)');
  expect(opening).not.toMatch(/Lint|other|\+80/);
  expect(text).toContain('Exact · Lint · other');
  expect(text).not.toContain('private-session');
  for (const width of [34, 78]) {
    const lines = [...impactDetails(entry, width)];
    expect(lines.slice(0, 7).map(line => line.text).join(' ')).toContain('Exact · Test results');
    for (const line of lines) expect(Bun.stringWidth(line.text)).toBeLessThanOrEqual(width);
  }
});

test('similar groups with no measured baseline show no difference', () => {
  const text = details(measured(impact, [{
    project: 'demo', kind: 'review', model: 'model-a', indicator: 'tests', match: 'similar',
    companions: [], controlSkills: [{ name: 'routine', source: 'global' }],
    withSkill: { bad: 1, known: 2, unknown: 0, refs: [] }, baseline: { bad: 0, known: 0, unknown: 2, refs: [] },
    delta: null, review: false,
  }]));
  expect(text).toContain('Similar · Test results');
  expect(text).toContain('Comparison skills: routine (global)');
  expect(text).toContain('Without skill: not measured · 2 unknown');
  expect(text).toContain('Difference unknown');
  expect(text).not.toContain('Difference in adverse outcome rates:');
});

test('wide names and control characters do not hide evidence or recommendations on narrow terminals', () => {
  const entry = measured(impact);
  entry.name = '\x1b[2J\n' + '文'.repeat(50);
  entry.sources[0].source = 'source\t' + 'a'.repeat(100);
  for (const width of [32, 55, 56, 67, 68, 85, 86, 140]) {
    expect(Bun.stringWidth(impactLine(width).text)).toBe(width);
    const { text: line } = impactLine(width, entry);
    expect(Bun.stringWidth(line)).toBe(width);
    expect(line).not.toMatch(/[\x1b\n\t]/);
    expect(line).toMatch(/3\/5\s+60%\s+○ Gather/);
  }
  for (const { text } of [...impactDetails(entry, 32), ...combinationEvidence(impact, 32)]) {
    expect(Bun.stringWidth(text)).toBeLessThanOrEqual(32);
    expect(text).not.toMatch(/[\x1b\n\t]/);
  }
});
