import { expect, test } from 'bun:test';
import { combinationEvidence, impactDetails, impactLine } from '../src/impact-view';
import type { Comparison, Row, SkillImpact } from '../src/model';

const missing = { total: 0, known: 0 };
const empty: SkillImpact = {
  tasks: 0, incomplete: 0, observed: 0, eligible: 0, outcomes: {}, exploratory: [], recommendation: 'insufficient',
  metrics: {
    tokens: missing, cost: missing, durationMs: missing, toolCalls: missing,
    checks: missing, retries: missing, recoveries: missing,
  },
};
const row: Row = {
  name: 'review', source: '?', category: null, sessions: 1, shared: 0, loads: 3, unassessed: 0,
  via: { command: 0, read: 3, autoload: 0, unknown: 0 }, daily: {}, refs: ['private-session'],
  comparisons: [], review: false,
};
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
  return impactDetails(entry, 140).map(line => line.text).join('\n');
}

test('empty outcomes and unavailable data do not imply a zero failure rate', () => {
  expect(details(row)).toContain('Impact data unavailable');
  const entry = { ...row, impact: empty };
  expect(impactLine(80, entry).text).toMatch(/0\/0\s+—\s+○ Gather evidence/);
  const text = details(entry);
  expect(text).toContain('Tokens: not measured (n=0)');
  expect(text).toContain('No indicator has measurements in both groups');
  expect(text).not.toMatch(/NaN|Infinity|0%|private-session/);
});

test('coverage counts tasks rather than loads or indicators', () => {
  const text = combinationEvidence(impact, 100).map(line => line.text).join('\n');
  expect(text).toContain('3/5 tasks (60%)');
  expect(text).toContain('2 tasks, including 1 from incomplete sessions');
  expect(text).toContain('Test command: 0/3 (0%) · 2 unknown');
  expect(text).toContain('Test results: 1/2 (50%) · 3 unknown');
  expect(text).not.toContain('Recommendation');
});

test('each average uses its own measured task count and distinguishes zero from missing data', () => {
  const text = details({ ...row, impact });
  expect(text).toContain('Tokens: 60 (n=2)');
  expect(text).toContain('Estimated cost: USD 0.00 (n=1)');
  expect(text).toContain('Duration: not measured (n=0)');
  expect(text).toContain('Completed: 1.5 (n=4) · total 6');
  expect(text).toContain('Retried after failure: 0.5 (n=4) · total 2');
  expect(text).toContain('Passed after failure: 0.25 (n=4) · total 1');
});

const context = { project: 'demo', kind: 'review', model: 'model-a', indicator: 'tests' as const };
const comparison: Comparison = {
  ...context, match: 'exact', companions: [], controlSkills: [],
  withSkill: { bad: 3, known: 10, unknown: 0, refs: ['private-session'] },
  baseline: { bad: 2, known: 20, unknown: 1, refs: [] }, delta: 20, review: true,
};

test('differences subtract the rate without the skill and separate exploratory from exact comparisons', () => {
  const text = details({
    ...row, review: true, comparisons: [comparison],
    impact: {
      ...empty, tasks: 10, observed: 10, eligible: 10, outcomes: { tests: comparison.withSkill }, recommendation: 'review',
      exploratory: [{ ...context, withSkill: { bad: 3, known: 10 }, baseline: { bad: 12, known: 30 }, delta: -10 }],
    },
  });
  const opening = text.split('Observed outcomes:')[0];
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
    ...row, review: true, name: '文'.repeat(60), impact: { ...impact, recommendation: 'improve' },
    comparisons: [
      { ...comparison, indicator: 'lint', project: 'other' },
      { ...comparison, project },
      { ...comparison, project, model: 'model-b', withSkill: { ...comparison.withSkill, bad: 9 }, delta: 80 },
      { ...comparison, project: 'second', withSkill: { ...comparison.withSkill, bad: 5 }, delta: 40 },
    ],
  };
  const text = details(entry);
  const opening = text.split('Observed outcomes:')[0];
  expect(opening).toContain('Prioritize fixes');
  expect(opening.match(/Exact · Test results/g)).toHaveLength(2);
  expect(opening).toContain(`+20 percentage points · Project: ${project}`);
  expect(opening).toContain('+40 percentage points · Project: second');
  expect(opening).toContain('With skill: 5/10 (50%) · Without skill: 2/20 (10%)');
  expect(opening).not.toMatch(/Lint|other|\+80/);
  expect(text).toContain('Exact · Lint · other');
  expect(text).not.toContain('private-session');
  for (const width of [34, 78]) {
    const lines = impactDetails(entry, width);
    expect(lines.slice(0, 7).map(line => line.text).join(' ')).toContain('Exact · Test results');
    for (const line of lines) expect(Bun.stringWidth(line.text)).toBeLessThanOrEqual(width);
  }
});

test('Impact distinguishes wide names with shared hash prefixes on both sides of the Source threshold', () => {
  for (const width of [32, 85, 86]) {
    const labels = [1, 2].map(ordinal => {
      const entry = { ...row, name: '文'.repeat(40), source: `managed-skills#123456789${ordinal}`, impact };
      const { text } = impactLine(width, entry, { ordinal, sameProvider: true });
      expect(Bun.stringWidth(text)).toBe(width);
      expect(text).toMatch(/3\/5\s+60%\s+○ Gather/);
      expect(text.includes('managed-skills')).toBe(width >= 86);
      return text;
    });
    expect(labels[0]).not.toBe(labels[1]);
  }
});

test('similar groups with no measured baseline show no difference', () => {
  const text = details({
    ...row, impact, comparisons: [{
      project: 'demo', kind: 'review', model: 'model-a', indicator: 'tests', match: 'similar',
      companions: [], controlSkills: [{ name: 'routine', source: 'global' }],
      withSkill: { bad: 1, known: 2, unknown: 0, refs: [] }, baseline: { bad: 0, known: 0, unknown: 2, refs: [] },
      delta: null, review: false,
    }]
  });
  expect(text).toContain('Similar · Test results');
  expect(text).toContain('Comparison skills: routine (global)');
  expect(text).toContain('Without skill: not measured · 2 unknown');
  expect(text).toContain('Difference unknown');
  expect(text).not.toContain('Difference in adverse outcome rates:');
});

test('wide names and control characters do not hide evidence or recommendations on narrow terminals', () => {
  const entry = { ...row, impact, name: '\x1b[2J\n' + '文'.repeat(50), source: 'source\t' + 'a'.repeat(100) };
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
