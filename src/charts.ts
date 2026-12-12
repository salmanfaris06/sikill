import type { Activity, ActivityDay } from './model';
import { line, wrap, type Line, type Segment, type Tone } from './view';

// Keep each legend label and its count on the same line.
function labels(items: Segment[], width: number): Line[] {
  const lines: Line[] = [];
  let spans: Segment[] = [];
  let used = 0;
  const gap = items.reduce((n, item) => n + item.text.length, 0) + (items.length - 1) * 2 > width ? ' ' : '  ';
  for (const item of items) {
    if (used && used + gap.length + item.text.length > width) {
      lines.push(line(spans));
      spans = [];
      used = 0;
    }
    if (used) spans.push({ text: gap });
    used += (used ? gap.length : 0) + item.text.length;
    spans.push(item);
  }
  lines.push(line(spans));
  return lines;
}

export function overviewChart(a: Activity, width: number, height: number): Line[] {
  const { daily, total } = a;
  const margin = String(total).length + 2;
  const plot = width - margin;
  const interval = Math.max(1, Math.ceil(daily.length / plot));
  const bars: { read: number; command: number; loads: number }[] = [];
  let read = 0, command = 0, peak = 0;
  for (let i = 0; total && i < daily.length; i += interval) {
    const bar = { read: 0, command: 0, loads: 0 };
    const end = Math.min(i + interval, daily.length);
    for (let j = i; j < end; j++) {
      const day = daily[j];
      bar.read += day.via.read;
      bar.command += day.via.command;
      bar.loads += day.loads;
    }
    read += bar.read;
    command += bar.command;
    peak = Math.max(peak, bar.loads);
    bars.push(bar);
  }

  const other = total - read - command;
  let legend = labels([
    { text: `█ Reads ${read}`, tone: 'read' },
    { text: `▓ Commands ${command}`, tone: 'command' },
    { text: `░ Other ${other}`, tone: 'other' },
    { text: `Total ${total}`, tone: 'accent' },
  ], width);
  // Shorten the legend if large counts leave no space for bars.
  if (legend.length === height - 1) {
    legend = labels([
      { text: `█ R ${read}`, tone: 'read' }, { text: `▓ C ${command}`, tone: 'command' },
      { text: `░ O ${other}`, tone: 'other' }, { text: `Σ ${total}`, tone: 'accent' },
    ], width);
  }
  const rows = height - legend.length - 1;
  const lines: Line[] = [];
  if (!peak) {
    for (let y = 0; y < rows; y++) {
      lines.push({ text: y === Math.floor(rows / 2) ? 'No skill loads in this period.' : '', tone: 'muted' });
    }
  } else {
    const slot = plot / bars.length;
    const size = Math.max(1, Math.min(6, Math.floor(slot) - 1));
    // Round cumulative boundaries so segments never exceed the bar height.
    for (const bar of bars) {
      if (!bar.loads) continue;
      const units = Math.max(1, Math.round(bar.loads * rows / peak));
      bar.command = Math.round((bar.read + bar.command) * units / bar.loads);
      bar.read = Math.round(bar.read * units / bar.loads);
      bar.loads = units;
    }
    for (let y = rows; y > 0; y--) {
      const middle = rows >= 5 && y === Math.floor(rows / 2) && peak >= rows;
      const tick = y === rows ? String(peak) : middle ? String(Math.round(peak * y / rows)) : '';
      const spans: Segment[] = [{ text: tick.padStart(margin - 2) + ' │', tone: 'muted' }];
      let cursor = 0;
      for (let i = 0; i < bars.length; i++) {
        const bar = bars[i];
        if (bar.loads < y && y > 1) continue;
        const x = Math.floor((i + 0.5) * slot - size / 2);
        if (x > cursor) spans.push({ text: ' '.repeat(x - cursor) });
        if (!bar.loads) spans.push({ text: '·'.repeat(size), tone: 'rule' });
        else if (y <= bar.read) spans.push({ text: '█'.repeat(size), tone: 'read' });
        else if (y <= bar.command) spans.push({ text: '▓'.repeat(size), tone: 'command' });
        else spans.push({ text: '░'.repeat(size), tone: 'other' });
        cursor = x + size;
      }
      lines.push(line(spans));
    }
  }
  const unit = `${interval} day${interval === 1 ? '' : 's'}/bar`;
  let range = daily[0]?.date ?? '';
  if (daily.length > 1) {
    const left = Math.floor((width - unit.length) / 2);
    range = (range.padEnd(left) + unit).padEnd(width - 10) + daily[daily.length - 1].date;
  }
  lines.push({ text: range, tone: 'muted' });
  return lines.concat(legend);
}

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const intensity = '·░▒▓█';
const heat: Tone[] = ['rule', 'muted', 'highlight', 'accent', 'read'];

function calendar(daily: ActivityDay[], width: number, peak: number, lines: Line[], selected?: string) {
  // ISO dates already represent local days. Avoid a second time zone conversion.
  const offset = (new Date(daily[0].date).getUTCDay() + 6) % 7;
  const weeks = Math.ceil((daily.length + offset) / 7);
  const stride = Math.min(7, Math.max(2, Math.floor((width - 5) / weeks)));
  const columns = Math.floor((width - 5) / stride);
  const labelEvery = Math.ceil(6 / stride);
  for (let start = 0; start < weeks; start += columns) {
    const end = Math.min(weeks, start + columns);
    const first = daily[Math.max(0, start * 7 - offset)].date;
    const last = daily[Math.min(daily.length, end * 7 - offset) - 1].date;
    lines.push({ text: `${first} – ${last}`, tone: 'highlight' });
    let dates = '';
    for (let w = start; w < end; w += labelEvery) {
      const x = 5 + (w - start) * stride;
      if (x + 5 > width) break;
      const date = daily[Math.max(0, w * 7 - offset)].date;
      dates = dates.padEnd(x) + date.slice(5);
    }
    lines.push({ text: dates, tone: 'muted' });
    for (const [d, weekday] of weekdays.entries()) {
      const spans: Segment[] = [{ text: weekday + '  ', tone: 'muted' }];
      for (let w = start; w < end; w++) {
        const day = daily[w * 7 + d - offset];
        const level = day?.loads ? Math.ceil(day.loads * 4 / peak) : 0;
        const glyph = day ? intensity[level].repeat(stride >= 3 ? 2 : 1) : ' ';
        const chosen = day && day.date === selected;
        spans.push({ text: (chosen ? '▣' : glyph).padEnd(stride), tone: chosen ? 'selected' : heat[level] });
      }
      lines.push(line(spans));
    }
    lines.push({ text: '' });
  }
}

export function statsLines(a: Activity, width: number, selected?: string): Line[] {
  const { daily, activeDays, streak, longest, peakHour } = a;
  const hours = Array<number>(24).fill(0);
  let peak = 0;
  for (const day of daily) {
    if (!day.loads) continue;
    peak = Math.max(peak, day.loads);
    for (let h = 0; h < 24; h++) hours[h] += day.hours[h];
  }
  const lines = labels([
    { text: `Active days: ${activeDays}/${daily.length}`, tone: 'accent' },
    { text: `Current streak: ${streak}`, tone: 'read' },
    { text: `Longest: ${longest} day${longest === 1 ? '' : 's'}`, tone: 'highlight' },
  ], width);
  lines.push({ text: '' }, { text: '▦ Skill load calendar', tone: 'accent' });
  if (daily.length) {
    const scale = peak ? `· 0   ░ ▒ ▓ █ ${peak} loads/day` : '· 0 loads';
    if (peak && scale.length <= width) {
      lines.push(line([
        { text: '· 0   ', tone: 'muted' },
        ...[1, 2, 3, 4].map(level => ({ text: intensity[level] + ' ', tone: heat[level] })),
        { text: `${peak} loads/day`, tone: 'muted' },
      ]));
    } else for (const text of wrap(scale, width)) lines.push({ text, tone: 'muted' });
    calendar(daily, width, peak, lines, selected);
  } else {
    lines.push({ text: '○ No activity.', tone: 'muted' }, { text: '' });
  }

  const hour = (h: number) => String(h).padStart(2, '0') + ':00';
  const max = peakHour === null ? 0 : hours[peakHour];
  const digits = String(max).length;
  const columns = Math.min(3, Math.floor(width / (24 + digits))) || 1;
  const rows = 24 / columns;
  const size = Math.floor((width + 3) / columns) - 3 - 8 - digits;
  lines.push({ text: '◷ Hourly loads (local time)', tone: 'accent' });
  const peakText = peakHour === null ? 'Peak hour: —' : `Peak hour: ${hour(peakHour)} (${max})`;
  for (const text of wrap(peakText, width)) lines.push({ text });
  for (let r = 0; r < rows; r++) {
    const spans: Segment[] = [];
    for (let h = r; h < 24; h += rows) {
      const count = hours[h];
      const bar = count ? '█'.repeat(Math.max(1, Math.round(size * count / max))) : '';
      const text = `${hour(h)}  ${String(count).padStart(digits)} ${bar.padEnd(size)}`;
      if (h !== r) spans.push({ text: '   ' });
      spans.push({ text, tone: h === peakHour ? 'command' : count ? 'read' : 'muted' });
    }
    lines.push(line(spans));
  }
  return lines;
}
