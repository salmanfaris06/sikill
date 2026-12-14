import type { Activity } from './model';
import { line, type Line, type Segment } from './view';

// Keep each legend label and its count on the same line.
function labels(items: Segment[], width: number): Line[] {
  const lines: Line[] = [];
  let spans: Segment[] = [];
  let used = 0;
  const space = width - items.reduce((n, item) => n + item.text.length, 0);
  const gap = space >= (items.length - 1) * 2 ? '  ' : ' ';
  for (const item of items) {
    if (used && used + gap.length + item.text.length > width) {
      lines.push(line(spans));
      spans = [];
      used = 0;
    }
    if (used) {
      const last = item === items.at(-1);
      const padding = last ? ' '.repeat(width - used - item.text.length) : gap;
      spans.push({ text: padding });
      used += padding.length;
    }
    used += item.text.length;
    spans.push(item);
  }
  lines.push(line(spans));
  return lines;
}

export const sourcePanelWidth = 24;
export const chartGap = 3;

function sourcePanel(a: Activity, read: number, command: number, height: number): Line[] {
  const width = sourcePanelWidth;
  const reads = Math.round(read * width / a.total);
  const known = Math.round((read + command) * width / a.total);
  const lines = [line([
    { text: '━'.repeat(reads), tone: 'read' },
    { text: '━'.repeat(known - reads), tone: 'command' },
    { text: '━'.repeat(width - known), tone: 'other' },
  ])];
  function pair(label: string, value: string, tone: Segment['tone']) {
    lines.push(line([{ text: label.padEnd(width - value.length), tone }, { text: value, tone: 'normal' }]));
  }
  pair('█ Reads', String(read), 'read');
  pair('▓ Commands', String(command), 'command');
  pair('░ Other', String(a.total - read - command), 'other');
  if (height >= 7) lines.push({ text: '─'.repeat(width), tone: 'rule' });
  if (a.peakHour !== null) pair('Peak (local)', `${String(a.peakHour).padStart(2, '0')}:00`, 'muted');
  if (height >= 6) pair('Current streak', `${a.streak} day${a.streak === 1 ? '' : 's'}`, 'muted');
  if (height >= 8) pair('Longest streak', `${a.longest} day${a.longest === 1 ? '' : 's'}`, 'muted');
  return lines;
}

export function overviewChart(a: Activity, available: number, height: number, split = false): Line[] {
  const { daily, total } = a;
  const side = split && total > 0;
  const width = side ? available - sourcePanelWidth - chartGap : available;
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
  let legend = side ? [] : labels([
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
      const spans: Segment[] = [
        { text: tick.padStart(margin - 2), tone: 'muted' },
        { text: ' │', tone: 'rule' },
      ];
      const barLevel = (y - 1) / Math.max(1, rows - 1);
      let cursor = 0;
      for (let i = 0; i < bars.length; i++) {
        const bar = bars[i];
        if (bar.loads < y && y > 1) continue;
        const x = Math.floor((i + 0.5) * slot - size / 2);
        if (x > cursor) spans.push({ text: (middle ? '┄' : ' ').repeat(x - cursor), tone: 'rule' });
        if (!bar.loads) spans.push({ text: '·'.repeat(size), tone: 'rule' });
        else if (y <= bar.read) spans.push({ text: '█'.repeat(size), tone: 'read', barLevel });
        else if (y <= bar.command) spans.push({ text: '▓'.repeat(size), tone: 'command', barLevel });
        else spans.push({ text: '░'.repeat(size), tone: 'other', barLevel });
        cursor = x + size;
      }
      if (middle && cursor < plot) spans.push({ text: '┄'.repeat(plot - cursor), tone: 'rule' });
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
  if (!side) return lines.concat(legend);
  const panel = sourcePanel(a, read, command, height);
  for (const [i, right] of panel.entries()) {
    const left = lines[i];
    lines[i] = line([
      ...(left.spans ?? [left]),
      { text: ' '.repeat(width - left.text.length + chartGap) },
      ...(right.spans ?? [right]),
    ]);
  }
  return lines;
}
