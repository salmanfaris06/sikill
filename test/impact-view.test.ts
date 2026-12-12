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
  name: 'ulasan', source: '?', category: null, sessions: 1, shared: 0, loads: 3, unassessed: 0,
  via: { command: 0, read: 3, autoload: 0, unknown: 0 }, daily: {}, refs: ['sesi-rahasia'],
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

test('hasil kosong dan data yang tidak tersedia bukan tingkat kegagalan nol', () => {
  expect(details(row)).toContain('Data dampak belum tersedia');
  const entry = { ...row, impact: empty };
  expect(impactLine(80, entry)).toMatch(/0\/0\s+—\s+Kumpulkan bukti/);
  const text = details(entry);
  expect(text).toContain('Token: belum terukur (n=0)');
  expect(text).toContain('Belum ada indikator terukur di kedua kelompok');
  expect(text).not.toMatch(/NaN|Infinity|0%|sesi-rahasia/);
});

test('cakupan menghitung tugas, bukan pemuatan atau jumlah indikator', () => {
  const text = combinationEvidence(impact, 100).map(line => line.text).join('\n');
  expect(text).toContain('3/5 tugas (60%)');
  expect(text).toContain('2 tugas, termasuk 1 dari sesi tidak lengkap');
  expect(text).toContain('Perintah tes: 0/3 (0%) · 2 belum diketahui');
  expect(text).toContain('Hasil tes: 1/2 (50%) · 3 belum diketahui');
  expect(text).not.toContain('Rekomendasi');
});

test('setiap rerata memakai jumlah tugas terukur sendiri dan memisahkan nol dari data yang hilang', () => {
  const text = details({ ...row, impact });
  expect(text).toContain('Token: 60 (n=2)');
  expect(text).toContain('Estimasi biaya: USD 0,00 (n=1)');
  expect(text).toContain('Durasi: belum terukur (n=0)');
  expect(text).toContain('Selesai: 1,5 (n=4) · total 6');
  expect(text).toContain('Diulang setelah gagal: 0,5 (n=4) · total 2');
  expect(text).toContain('Berhasil setelah gagal: 0,25 (n=4) · total 1');
});

test('selisih memakai arah dengan dikurangi tanpa dan memisahkan kelompok eksploratif dari setara', () => {
  const context = { project: 'demo', kind: 'review', model: 'model-a', indicator: 'tests' as const };
  const comparison: Comparison = {
    ...context, match: 'exact', companions: [], controlSkills: [],
    withSkill: { bad: 3, known: 10, unknown: 0, refs: ['sesi-rahasia'] },
    baseline: { bad: 2, known: 20, unknown: 1, refs: [] }, delta: 20, review: true,
  };
  const text = details({
    ...row, review: true, comparisons: [comparison],
    impact: {
      ...empty, tasks: 10, observed: 10, eligible: 10, outcomes: { tests: comparison.withSkill }, recommendation: 'review',
      exploratory: [{ ...context, withSkill: { bad: 3, known: 10 }, baseline: { bad: 12, known: 30 }, delta: -10 }],
    },
  });
  expect(text).toContain('Eksploratif · Hasil tes · demo');
  expect(text).toContain('Tanpa skill: 12/30 (40%)');
  expect(text).toContain('Selisih hasil buruk: -10 poin persentase');
  expect(text).toContain('! Tinjau · Setara · Hasil tes · demo');
  expect(text).toContain('Dengan skill: 3/10 (30%)');
  expect(text).toContain('Tanpa skill: 2/20 (10%) · 1 belum diketahui');
  expect(text).toContain('Selisih hasil buruk: +20 poin persentase');
  expect(text).not.toContain('sesi-rahasia');
});

test('kelompok serupa tanpa hasil pembanding tidak memiliki selisih', () => {
  const text = details({ ...row, impact, comparisons: [{
    project: 'demo', kind: 'review', model: 'model-a', indicator: 'tests', match: 'similar',
    companions: [], controlSkills: [{ name: 'rutin', source: 'global' }],
    withSkill: { bad: 1, known: 2, unknown: 0, refs: [] }, baseline: { bad: 0, known: 0, unknown: 2, refs: [] },
    delta: null, review: false,
  }] });
  expect(text).toContain('Serupa · Hasil tes');
  expect(text).toContain('Skill pembanding: rutin (global)');
  expect(text).toContain('Tanpa skill: belum terukur · 2 belum diketahui');
  expect(text).toContain('Selisih belum diketahui');
  expect(text).not.toContain('Selisih hasil buruk:');
});

test('nama lebar dan karakter kontrol tidak menutupi bukti dan saran pada terminal sempit', () => {
  const entry = { ...row, impact, name: '\x1b[2J\n' + '文'.repeat(50), source: 'asal\t' + 'a'.repeat(100) };
  for (const width of [32, 55, 56, 85, 86, 140]) {
    expect(Bun.stringWidth(impactLine(width))).toBe(width);
    const line = impactLine(width, entry);
    expect(Bun.stringWidth(line)).toBe(width);
    expect(line).not.toMatch(/[\x1b\n\t]/);
    expect(line).toMatch(/3\/5\s+60%\s+Kumpulkan/);
  }
  for (const { text } of [...impactDetails(entry, 32), ...combinationEvidence(impact, 32)]) {
    expect(Bun.stringWidth(text)).toBeLessThanOrEqual(32);
    expect(text).not.toMatch(/[\x1b\n\t]/);
  }
});
