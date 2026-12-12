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

test('empty periods show neither bars nor a spurious peak hour', () => {
  for (const daily of [[], [day(0), day(1)]]) {
    const a = { ...empty, daily };
    const chart = overviewChart(a, 40, 5);
    expect(chart).toHaveLength(5);
    expect(render(chart, 40)).toContain('Total 0');
    expect(chart.some(l => l.text.includes('No skill loads'))).toBe(true);
    const stats = render(statsLines(a, 34), 34);
    expect(stats).toContain('Peak hour: —');
    expect(stats).not.toMatch(/NaN|Infinity/);
    expect(stats.match(/\d\d:00\s+0/g)).toHaveLength(24);
  }
});

test('stacked bars preserve empty days, load sources and legend totals', () => {
  const a = { ...empty, daily: [day(0, 2, 2, 1, 1), day(1), day(2, 1)], total: 7 };
  const lines = overviewChart(a, 80, 8);
  const text = render(lines, 80);
  expect(lines).toHaveLength(8);
  expect(text).toContain('1 day/bar');
  expect(text).toMatch(/█ Reads 3\s+▓ Commands 2\s+░ Other 2\s+Total 7/);
  const stack = lines.slice(0, 6).map(l => l.spans?.find(s => /[█▓░]/.test(s.text))?.tone);
  expect(stack).toEqual(['other', 'other', 'command', 'command', 'read', 'read']);
  expect(lines[5].text).toMatch(/█+\s+·+\s+█+$/);
});

test('bars rounded to one cell retain the original load source', () => {
  const daily = [day(0, 1000), day(1, 1), day(2, 0, 1), day(3, 0, 0, 1)];
  const chart = overviewChart({ ...empty, total: 1003, daily }, 40, 5);
  expect(chart.some(l => /█+ +█+ +▓+ +░+$/.test(l.text))).toBe(true);
});

test('intervals group adjacent days and include the final partial interval', () => {
  const daily = Array.from({ length: 91 }, (_, i) => day(i, i === 90 ? 0 : 1, i === 90 ? 1 : 0));
  const a = { ...empty, daily, total: 91 };
  const lines = overviewChart(a, 40, 5);
  const text = render(lines, 40);
  expect(lines).toHaveLength(5);
  expect(text).toMatch(/2024-01-01\s+3 days\/bar\s+2024-03-31/);
  expect(lines[0].text).toMatch(/^\s*3 │/);
  expect(lines[0].text.match(/█/g)).toHaveLength(30);
  expect(lines.some(l => l.text.endsWith('▓'))).toBe(true);
  expect(text).toMatch(/Reads 90\s+▓ Commands 1\s+░ Other 0\s+Total 91/);
});

test('calendar places days in local weeks and sums hourly loads', () => {
  const daily = [day(6, 1, 0, 0, 0, 23), day(7, 2), day(8), day(9, 3, 0, 0, 0, 23)];
  const a = { ...empty, daily, total: 6, activeDays: 3, streak: 1, longest: 2, peakHour: 23 };
  for (const width of [34, 80, 120]) {
    const text = render(statsLines(a, width), width);
    expect(text).toContain('Active days: 3/4');
    expect(text).toContain('Current streak: 1');
    expect(text).toContain('Longest: 2 days');
    expect(text).toContain('2024-01-07 – 2024-01-10');
    expect(text).toMatch(/^Sun  ▒/m);
    expect(text).toMatch(/^Mon +▓/m);
    expect(text).toMatch(/^Tue +·/m);
    expect(text).toMatch(/^Wed +█/m);
    expect(text).toContain('Peak hour: 23:00 (4)');
    expect(text).toMatch(/00:00\s+2 █/);
    expect(text).toMatch(/23:00\s+4 █/);
  }
});

test('long calendars preserve every week, leap day and the last day', () => {
  const daily = Array.from({ length: 731 }, (_, i) => day(i, i === 59 || i === 730 ? 125000 : 0));
  const a = { ...empty, daily, total: 250000, activeDays: 2, streak: 1, longest: 1, peakHour: 0 };
  for (const width of [34, 80, 120]) {
    const text = render(statsLines(a, width), width);
    expect(text).toContain('2024-01-01');
    expect(text).toContain('2025-12-31');
    const cells = text.split('\n').filter(l => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) /.test(l)).join('');
    expect(cells.match(/·/g)).toHaveLength(729);
    expect(cells.match(/█/g)).toHaveLength(2);
    expect(text).toContain('Peak hour: 00:00 (250000)');
    for (const height of [5, 12]) {
      const w = Math.max(40, width);
      const chart = overviewChart(a, w, height);
      expect(chart).toHaveLength(height);
      expect(render(chart, w)).toContain('Total 250000');
    }
  }
});
