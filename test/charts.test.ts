import { expect, test } from 'bun:test';
import { overviewChart, statsLines } from '../src/charts';
import type { Activity, ActivityDay } from '../src/model';
import type { Line } from '../src/view';

const empty: Activity = {
  total: 0, activeDays: 0, streak: 0, longest: 0, peakHour: null,
  daily: [], projects: [], sessions: [],
};

function day(index: number, read = 0, command = 0, autoload = 0, unknown = 0, hour = 0): ActivityDay {
  const date = new Date(Date.UTC(2024, 0, index + 1)).toISOString().slice(0, 10);
  const loads = read + command + autoload + unknown;
  const hours = Array<number>(24).fill(0);
  hours[hour] = loads;
  return { date, loads, sessions: loads ? 1 : 0, via: { read, command, autoload, unknown }, hours, skills: [] };
}

function render(lines: Line[], width: number) {
  for (const { text, spans } of lines) {
    expect(Bun.stringWidth(text)).toBeLessThanOrEqual(width);
    if (spans) expect(spans.map(s => s.text).join('')).toBe(text);
  }
  return lines.map(l => l.text).join('\n');
}

test('periode kosong tidak membuat batang atau jam puncak semu', () => {
  for (const daily of [[], [day(0), day(1)]]) {
    const a = { ...empty, daily };
    const chart = overviewChart(a, 40, 5);
    expect(chart).toHaveLength(5);
    expect(render(chart, 40)).toContain('Total 0');
    expect(chart.some(l => l.text.includes('Tidak ada pemuatan'))).toBe(true);
    const stats = render(statsLines(a, 34), 34);
    expect(stats).toContain('Jam puncak: —');
    expect(stats).not.toMatch(/NaN|Infinity/);
    expect(stats.match(/\d\d\.00\s+0/g)).toHaveLength(24);
  }
});

test('tumpukan mempertahankan hari kosong, jalur pemuatan, dan jumlah legenda', () => {
  const a = { ...empty, daily: [day(0, 2, 2, 1, 1), day(1), day(2, 1)], total: 7 };
  const lines = overviewChart(a, 80, 8);
  const text = render(lines, 80);
  expect(lines).toHaveLength(8);
  expect(text).toContain('1 hari/batang');
  expect(text).toMatch(/█ Baca 3\s+▓ Perintah 2\s+░ Lain 2\s+Total 7/);
  const stack = lines.slice(0, 6).map(l => l.spans?.find(s => /[█▓░]/.test(s.text))?.tone);
  expect(stack).toEqual(['other', 'other', 'command', 'command', 'read', 'read']);
  expect(lines[5].text).toMatch(/█+\s+·+\s+█+$/);
});

test('batang kecil tetap memakai jalur asli walau tingginya dibulatkan ke satu sel', () => {
  const daily = [day(0, 1000), day(1, 1), day(2, 0, 1), day(3, 0, 0, 1)];
  const chart = overviewChart({ ...empty, total: 1003, daily }, 40, 5);
  expect(chart.some(l => /█+ +█+ +▓+ +░+$/.test(l.text))).toBe(true);
});

test('interval menggabungkan hari yang berdekatan dan menyertakan sisa terakhir', () => {
  const daily = Array.from({ length: 91 }, (_, i) => day(i, i === 90 ? 0 : 1, i === 90 ? 1 : 0));
  const a = { ...empty, daily, total: 91 };
  const lines = overviewChart(a, 40, 5);
  const text = render(lines, 40);
  expect(lines).toHaveLength(5);
  expect(text).toMatch(/2024-01-01\s+3 hari\/batang\s+2024-03-31/);
  expect(lines[0].text).toMatch(/^\s*3 │/);
  expect(lines[0].text.match(/█/g)).toHaveLength(30);
  expect(lines.some(l => l.text.endsWith('▓'))).toBe(true);
  expect(text).toMatch(/Baca 90\s+▓ Perintah 1\s+░ Lain 0\s+Total 91/);
});

test('kalender menempatkan hari pada pekan lokal dan menjumlahkan setiap jam', () => {
  const daily = [day(6, 1, 0, 0, 0, 23), day(7, 2), day(8), day(9, 3, 0, 0, 0, 23)];
  const a = { ...empty, daily, total: 6, activeDays: 3, streak: 1, longest: 2, peakHour: 23 };
  for (const width of [34, 80, 120]) {
    const text = render(statsLines(a, width), width);
    expect(text).toContain('Hari aktif: 3/4');
    expect(text).toContain('Beruntun hingga hari ini: 1');
    expect(text).toContain('Terpanjang: 2 hari');
    expect(text).toContain('2024-01-07 – 2024-01-10');
    expect(text).toMatch(/^Min  ▒/m);
    expect(text).toMatch(/^Sen +▓/m);
    expect(text).toMatch(/^Sel +·/m);
    expect(text).toMatch(/^Rab +█/m);
    expect(text).toContain('Jam puncak: 23.00 (4)');
    expect(text).toMatch(/00\.00\s+2 █/);
    expect(text).toMatch(/23\.00\s+4 █/);
  }
});

test('kalender panjang tidak memotong pekan, tahun kabisat, atau hari terakhir', () => {
  const daily = Array.from({ length: 731 }, (_, i) => day(i, i === 59 || i === 730 ? 125000 : 0));
  const a = { ...empty, daily, total: 250000, activeDays: 2, streak: 1, longest: 1, peakHour: 0 };
  for (const width of [34, 80, 120]) {
    const text = render(statsLines(a, width), width);
    expect(text).toContain('2024-01-01');
    expect(text).toContain('2025-12-31');
    const cells = text.split('\n').filter(l => /^(Sen|Sel|Rab|Kam|Jum|Sab|Min) /.test(l)).join('');
    expect(cells.match(/·/g)).toHaveLength(729);
    expect(cells.match(/█/g)).toHaveLength(2);
    expect(text).toContain('Jam puncak: 00.00 (250000)');
    for (const height of [5, 12]) {
      const w = Math.max(40, width);
      const chart = overviewChart(a, w, height);
      expect(chart).toHaveLength(height);
      expect(render(chart, w)).toContain('Total 250000');
    }
  }
});
