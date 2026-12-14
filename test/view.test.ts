import { expect, test } from 'bun:test';
import type { Row } from '../src/model';
import { details, patternLine, tableLine, trend } from '../src/view';

const row: Row = {
  name: 'review', category: null, sessions: 2, shared: 1, loads: 3, unassessed: 1,
  via: { command: 0, read: 2, autoload: 0, unknown: 1 },
  daily: { '2026-04-10': 2, '2026-04-12': 1 }, refs: ['a', 'b'], review: false,
  sources: [{
    name: 'review', source: '?', sessions: 2, loads: 3, category: null, exploratory: [],
    comparisons: [{
      project: 'demo', kind: 'review', model: 'model-a', indicator: 'tests',
      match: 'exact', companions: [], controlSkills: [],
      withSkill: { bad: 1, known: 1, unknown: 2, refs: ['a'] },
      baseline: { bad: 0, known: 0, unknown: 3, refs: [] },
      delta: null, review: false,
    }],
  }],
};

test('groups without measured outcomes show no difference or review flag', () => {
  const text = [...details(row, false, 100)].map(line => line.text).join('\n');
  expect(text).toMatch(/Unknown\s+2\s+3/);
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

test('rankings leave room for the skill name and reserve source IDs for details', () => {
  const entry = { ...row, name: '文'.repeat(40), sources: [{ ...row.sources[0], source: '.agents#1234567890' }] };
  for (const width of [32, 63, 64, 110]) {
    const { text } = tableLine(width, 'Main', entry, 1);
    expect(Bun.stringWidth(text)).toBe(width);
    expect(text).not.toMatch(/\.agents|\[\d+\]/);
    expect(text).toMatch(width < 46 ? /\s2$/ : width < 88 ? /\s2\s+3$/ : /\s2\s+3\s+1$/);
    const lines = [...details(entry, false, width)];
    expect(lines.some(l => l.text.includes('.agents#1234567890'))).toBe(true);
    expect(lines.every(l => Bun.stringWidth(l.text) <= width)).toBe(true);
  }
});

test('trends preserve empty days and period boundaries without summing sessions across days', () => {
  const period = [{ date: '2026-04-09' }, { date: '2026-04-13' }];
  const calendar = trend(row, 34, period);
  expect(calendar.length).toBe(5);
  const days = calendar.slice(0, 5).map(line => line.text.trim().split(/\s+/).slice(0, 2));
  expect(days).toEqual([['2026-04-13', '0'], ['2026-04-12', '1'], ['2026-04-11', '0'], ['2026-04-10', '2'], ['2026-04-09', '0']]);
  expect(tableLine(76, 'Main', { ...row, name: 'emil-design-system-review' }, 1).text).toContain('emil-design-system-review');
  expect(tableLine(32, 'Main', row, 1).text.trimEnd().endsWith('2')).toBe(true);
});

test('similar matches explain routine differences and pairs show sources and counts', () => {
  const skills = [{ name: 'a', source: 'global' }, { name: 'b', source: 'lokal#abc123' }];
  const entry = {
    ...row, category: 'specific' as const, sources: [{
      ...row.sources[0], comparisons: [
        { ...row.sources[0].comparisons[0], match: 'similar' as const, companions: skills, controlSkills: [skills[0]] },
      ],
    }],
  };
  const text = [...details(entry, false, 100)].map(l => l.text).join('\n');
  expect(text).toContain('Routine skills also differ. This comparison cannot trigger a review.');
  expect(text).toContain('Comparison skills: a (global)');
  expect(text).toContain('Companion skills: a (global) + b (local#abc123)');
  const combo = { skills: skills.map(s => ({ name: s.name, sources: [s.source] })), refs: ['s1'], tasks: 3, hasRoutine: false };
  expect(patternLine(40, 'Pairs', combo, 1).text).toMatch(/a \+ b\s+3\s+1$/);
  expect(patternLine(76, 'Pairs', combo, 1).text).toMatch(/—\s+—\s+3\s+1$/);
  expect([...details(combo, false, 60)].map(l => l.text)).toContain('b · local#abc123');
  expect(skills[1].source).toBe('lokal#abc123');
});

test('a clipped pattern keeps right-aligned counts without source labels', () => {
  const skills = ['文'.repeat(40), 'review'].map(name => ({ name, sources: ['.agents#1234567890', '?'] }));
  const combo = { skills, refs: ['one'], tasks: 12, hasRoutine: false };
  for (const view of ['Pairs', 'Combinations'] as const) {
    for (const width of [32, 76]) {
      const { text } = patternLine(width, view, combo, 1);
      expect(Bun.stringWidth(text)).toBe(width);
      expect(text).toMatch(/文….*\s12\s+1$/);
      expect(text).not.toMatch(/\.agents|\[\d+\]/);
    }
  }
});
