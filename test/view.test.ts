import { expect, test } from 'bun:test';
import type { Row } from '../src/model';
import { details, tableLine, trend } from '../src/view';

const row: Row = {
  name: 'ulasan', source: '?', category: null, sessions: 2, shared: 1, loads: 3, unassessed: 1,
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

test('kelompok tanpa hasil tidak diberi selisih atau tanda tinjauan', () => {
  const text = details(row, false, 100).map(line => line.text).join('\n');
  expect(text).toContain('Tidak diketahui');
  expect(text).toContain('1/1 buruk/dinilai · 2 belum diketahui');
  expect(text).toContain('0/0 buruk/dinilai · 3 belum diketahui');
  expect(text).not.toContain('poin persentase');
  expect(text).not.toContain('Perlu ditinjau');
});

test('nama lebar dan karakter kontrol tidak menggeser angka sesi', () => {
  const entry = { ...row, name: '\x1b[2J\n\t' + '文'.repeat(40) };
  const line = tableLine(32, 0, entry, 1);
  expect(line).not.toMatch(/[\x1b\n\t]/);
  expect(Bun.stringWidth(line)).toBe(32);
  expect(line.endsWith('2')).toBe(true);
});

test('tren mempertahankan hari kosong dan batas periode tanpa menjumlahkan sesi lintas hari', () => {
  const period = [{ date: '2026-04-09' }, { date: '2026-04-13' }];
  const days = trend(row, 34, period).map(line => line.text.trim().split(/\s+/).slice(0, 2));
  expect(days).toEqual([['2026-04-13', '0'], ['2026-04-12', '1'], ['2026-04-11', '0'], ['2026-04-10', '2'], ['2026-04-09', '0']]);
  expect(tableLine(76, 0, { ...row, name: 'emil-design-system-review' }, 1)).toContain('emil-design-system-review');
  expect(tableLine(32, 0, row, 1).trimEnd().endsWith('2')).toBe(true);
});

test('rincian serupa menyebut perbedaan rutin dan pasangan menampilkan sumber serta bukti', () => {
  const skills = [{ name: 'a', source: 'global' }, { name: 'b', source: 'project' }];
  const entry = {
    ...row, category: 'specific' as const, comparisons: [
      { ...row.comparisons[0], match: 'similar' as const, companions: skills, controlSkills: [skills[0]] },
    ]
  };
  const text = details(entry, false, 100).map(l => l.text).join('\n');
  expect(text).toContain('Skill rutin juga berbeda. Tidak memicu tinjauan.');
  expect(text).toContain('Skill pembanding: a (global)');
  const combo = { skills, refs: ['s1'], tasks: 3, hasRoutine: false };
  expect(tableLine(40, 4, combo, 1)).toMatch(/a \+ b\s+3\s+1$/);
  expect(details(combo, false, 60).map(l => l.text)).toContain('b · project');
});
