import { expect, test } from 'bun:test';
import type { Row } from '../src/model';
import { details, patternLine, tableLine, trend } from '../src/view';

const row: Row = {
  name: 'review', source: '?', category: null, sessions: 2, shared: 1, loads: 3, unassessed: 1,
  via: { command: 0, read: 2, autoload: 0, unknown: 1 },
  daily: { '2026-04-10': 2, '2026-04-12': 1 }, refs: ['a', 'b'], review: false,
  comparisons: [{
    project: 'demo', kind: 'review', model: 'model-a', indicator: 'tests',
    match: 'exact', companions: [], controlSkills: [],
    withSkill: { bad: 1, known: 1, unknown: 2, refs: ['a'] },
    baseline: { bad: 0, known: 0, unknown: 3, refs: [] },
    delta: null, review: false,
  }],
};

test('groups without measured outcomes show no difference or review flag', () => {
  const text = details(row, false, 100).map(line => line.text).join('\n');
  expect(text).toContain('Source: Unknown');
  expect(text).toContain('1/1 adverse/measured · 2 unknown');
  expect(text).toContain('0/0 adverse/measured · 3 unknown');
  expect(text).not.toContain('percentage points');
  expect(text).not.toContain('Needs review');
});

test('wide names and control characters do not shift the session count', () => {
  const entry = { ...row, name: '\x1b[2J\n\t' + '文'.repeat(40) };
  const { text: line } = tableLine(32, 'Main', entry, 1);
  expect(line).not.toMatch(/[\x1b\n\t]/);
  expect(Bun.stringWidth(line)).toBe(32);
  expect(line.endsWith('2')).toBe(true);
});

test('rankings keep distinct markers and counts when the Source column appears or disappears', () => {
  for (const width of [32, 63, 64]) {
    const labels = [1, 2].map(ordinal => {
      const entry = { ...row, name: '文'.repeat(40), source: `.agents#123456789${ordinal}` };
      const { text } = tableLine(width, 'Main', entry, 1, { ordinal, sameProvider: true });
      expect(Bun.stringWidth(text)).toBe(width);
      expect(text).toMatch(width < 46 ? /\s2$/ : /\s2\s+3$/);
      expect(text.includes('.agents')).toBe(width >= 64);
      return text;
    });
    expect(labels[0]).not.toBe(labels[1]);
  }
  const entry = { ...row, name: 'go', source: '.omp#1234567890' };
  expect(tableLine(63, 'Main', entry, 1, { ordinal: 1, sameProvider: false }).text).toContain('go:.omp');
  expect(tableLine(63, 'Main', entry, 1).text).not.toContain('.omp');
});

test('trends preserve empty days and period boundaries without summing sessions across days', () => {
  const period = [{ date: '2026-04-09' }, { date: '2026-04-13' }];
  const days = trend(row, 34, period).map(line => line.text.trim().split(/\s+/).slice(0, 2));
  expect(days).toEqual([['2026-04-13', '0'], ['2026-04-12', '1'], ['2026-04-11', '0'], ['2026-04-10', '2'], ['2026-04-09', '0']]);
  expect(tableLine(76, 'Main', { ...row, name: 'emil-design-system-review' }, 1).text).toContain('emil-design-system-review');
  expect(tableLine(32, 'Main', row, 1).text.trimEnd().endsWith('2')).toBe(true);
});

test('similar matches explain routine differences and pairs show sources and counts', () => {
  const skills = [{ name: 'a', source: 'global' }, { name: 'b', source: 'lokal#abc123' }];
  const entry = {
    ...row, category: 'specific' as const, comparisons: [
      { ...row.comparisons[0], match: 'similar' as const, companions: skills, controlSkills: [skills[0]] },
    ]
  };
  const text = details(entry, false, 100).map(l => l.text).join('\n');
  expect(text).toContain('Routine skills also differ. This comparison cannot trigger a review.');
  expect(text).toContain('Comparison skills: a (global)');
  expect(text).toContain('Companion skills: a (global) + b (local#abc123)');
  const combo = { skills, refs: ['s1'], tasks: 3, hasRoutine: false };
  expect(patternLine(40, 'Pairs', s => s.name, combo, 1).text).toMatch(/a \+ b\s+3\s+1$/);
  expect(patternLine(76, 'Pairs', s => s.name, combo, 1).text).toMatch(/—\s+—\s+3\s+1$/);
  expect(details(combo, false, 60).map(l => l.text)).toContain('b · local#abc123');
  expect(skills[1].source).toBe('lokal#abc123');
});
