import type { Activity, ActivityDay } from './model';
import { wrap, type Line, type Segment } from './view';

function line(spans: Segment[]): Line {
  return { text: spans.map(s => s.text).join(''), spans };
}

// Jangan pisahkan angka dari labelnya saat memindahkan legenda ke baris berikutnya.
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
    { text: `█ Baca ${read}`, tone: 'read' },
    { text: `▓ Perintah ${command}`, tone: 'command' },
    { text: `░ Lain ${other}`, tone: 'other' },
    { text: `Total ${total}`, tone: 'accent' },
  ], width);
  // Bila angka sangat panjang, pertahankan total dan sisakan ruang untuk grafik.
  if (legend.length === height - 1) {
    legend = labels([
      { text: `█ Baca ${read}`, tone: 'read' }, { text: `▓ Perintah ${command}`, tone: 'command' },
      { text: `░ L ${other}`, tone: 'other' }, { text: `Σ ${total}`, tone: 'accent' },
    ], width);
  }
  const rows = height - legend.length - 1;
  const lines: Line[] = [];
  if (!peak) {
    for (let y = 0; y < rows; y++) {
      lines.push({ text: y === Math.floor(rows / 2) ? 'Tidak ada pemuatan dalam periode ini.' : '', tone: 'muted' });
    }
  } else {
    const slot = plot / bars.length;
    const size = Math.max(1, Math.min(6, Math.floor(slot) - 1));
    // Bulatkan batas kumulatif agar tinggi segmen tidak melebihi tinggi batang.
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
  const unit = `${interval} hari/batang`;
  let range = daily[0]?.date ?? '';
  if (daily.length > 1) {
    const left = Math.floor((width - unit.length) / 2);
    range = (range.padEnd(left) + unit).padEnd(width - 10) + daily[daily.length - 1].date;
  }
  lines.push({ text: range, tone: 'muted' });
  return lines.concat(legend);
}

const weekdays = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const intensity = '·░▒▓█';

function calendar(daily: ActivityDay[], width: number, peak: number, lines: Line[], selected?: string) {
  // Tanggal ISO sudah mewakili hari lokal. Hindari konversi zona waktu kedua.
  const offset = (new Date(daily[0].date).getUTCDay() + 6) % 7;
  const weeks = Math.ceil((daily.length + offset) / 7);
  const stride = Math.min(7, Math.max(2, Math.floor((width - 5) / weeks)));
  const columns = Math.floor((width - 5) / stride);
  const labelEvery = Math.ceil(6 / stride);
  for (let start = 0; start < weeks; start += columns) {
    const end = Math.min(weeks, start + columns);
    const first = daily[Math.max(0, start * 7 - offset)].date;
    const last = daily[Math.min(daily.length, end * 7 - offset) - 1].date;
    lines.push({ text: `${first} – ${last}`, tone: 'accent' });
    let dates = '';
    for (let w = start; w < end; w += labelEvery) {
      const x = 5 + (w - start) * stride;
      if (x + 5 > width) break;
      const date = daily[Math.max(0, w * 7 - offset)].date;
      dates = dates.padEnd(x) + date.slice(8) + '/' + date.slice(5, 7);
    }
    lines.push({ text: dates, tone: 'muted' });
    for (const [d, weekday] of weekdays.entries()) {
      const spans: Segment[] = [{ text: weekday + '  ', tone: 'muted' }];
      for (let w = start; w < end; w++) {
        const day = daily[w * 7 + d - offset];
        const level = day?.loads ? Math.ceil(day.loads * 4 / peak) : 0;
        const glyph = day ? intensity[level].repeat(stride >= 3 ? 2 : 1) : ' ';
        const chosen = day && day.date === selected;
        spans.push({ text: (chosen ? '▣' : glyph).padEnd(stride), tone: chosen ? 'selected' : level ? 'accent' : 'rule' });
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
    { text: `Hari aktif: ${activeDays}/${daily.length}`, tone: 'accent' },
    { text: `Beruntun hingga hari ini: ${streak}` },
    { text: `Terpanjang: ${longest} hari` },
  ], width);
  lines.push({ text: '' }, { text: 'Kalender pemuatan', tone: 'accent' });
  if (daily.length) {
    const scale = peak ? `· 0   ░ ▒ ▓ █ ${peak} pemuatan/hari` : '· 0 pemuatan';
    for (const text of wrap(scale, width)) lines.push({ text, tone: 'muted' });
    calendar(daily, width, peak, lines, selected);
  } else {
    lines.push({ text: 'Tidak ada aktivitas.', tone: 'muted' }, { text: '' });
  }

  const hour = (h: number) => String(h).padStart(2, '0') + '.00';
  const max = peakHour === null ? 0 : hours[peakHour];
  const digits = String(max).length;
  const columns = Math.min(3, Math.floor(width / (24 + digits))) || 1;
  const rows = 24 / columns;
  const size = Math.floor((width + 3) / columns) - 3 - 8 - digits;
  lines.push({ text: 'Pemuatan per jam lokal', tone: 'accent' });
  const peakText = peakHour === null ? 'Jam puncak: —' : `Jam puncak: ${hour(peakHour)} (${max})`;
  for (const text of wrap(peakText, width)) lines.push({ text });
  for (let r = 0; r < rows; r++) {
    const spans: Segment[] = [];
    for (let h = r; h < 24; h += rows) {
      const count = hours[h];
      const bar = count ? '█'.repeat(Math.max(1, Math.round(size * count / max))) : '';
      const text = `${hour(h)}  ${String(count).padStart(digits)} ${bar.padEnd(size)}`;
      if (h !== r) spans.push({ text: '   ' });
      spans.push({ text, tone: h === peakHour ? 'accent' : count ? 'normal' : 'muted' });
    }
    lines.push(line(spans));
  }
  return lines;
}
