import type { Combination, Comparison, Evidence, Indicator, Report, Row, Skill } from './model';

export type Unobserved = { name: string; sources: Skill[] };
export type Entry = Row | Unobserved | Combination;
export type Tone = 'normal' | 'accent' | 'highlight' | 'muted' | 'warning' | 'error' | 'active' | 'selected' | 'read' | 'command' | 'other' | 'rule';
export type Segment = { text: string; tone?: Tone; barLevel?: number };
export type Line = Segment & { spans?: Segment[] };

export function line(spans: Segment[]): Line {
  return { text: spans.map(s => s.text).join(''), spans };
}

// Reserve the same number of cells for every row. A missing denominator is not 0%.
export function meter(value: number, total: number, width: number, tone: Tone): Segment[] {
  if (!total) return [{ text: cell('—', width), tone: 'muted' }];
  const filled = !value ? 0 : value === total ? width : Math.max(1, Math.min(width - 1, Math.round(value * width / total)));
  return [
    { text: '━'.repeat(filled), tone },
    { text: '─'.repeat(width - filled), tone: 'rule' },
  ];
}

export const indicators: Record<Indicator, string> = {
  testCommand: 'Test command', lint: 'Lint', typecheck: 'Type check',
  build: 'Build', tests: 'Test results', correction: 'User correction',
};
export const kinds: Record<string, string> = {
  bug: 'Bug fix', feature: 'Feature', review: 'Review', docs: 'Documentation',
};
export const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
export const points = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

// Names, paths and IDs from history must not change the terminal layout or mode.
function plain(text: string): string {
  return text.replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu, ' ');
}

export function clip(text: string, width: number): string {
  const safe = plain(text);
  if (Bun.stringWidth(safe) <= width) return safe;
  // Bun.sliceAnsi includes the whole glyph if the cut lands in its second cell.
  const value = Bun.sliceAnsi(safe, 0, width, '…');
  return Bun.stringWidth(value) <= width ? value : Bun.sliceAnsi(safe, 0, width - 1, '…');
}

export function wrap(text: string, width: number): string[] {
  return Bun.wrapAnsi(plain(text), width, { hard: true }).split('\n');
}

export function title(entry: Entry): string {
  return 'skills' in entry ? entry.skills.map(s => s.name).join(' + ') : entry.name;
}

function sourceLabel(id: string): string {
  return id === '?' ? 'Unknown' : id.replace(/^lokal#/, 'local#');
}

export function source(entry: Skill): string {
  return sourceLabel(entry.source);
}

// Keep the discriminator visible when a long name would push it out of the column.
export function fitIdentifier(text: string, width: number): string {
  const suffix = text.match(/#(?:[a-f0-9]{8}|[a-f0-9]{10})$/)?.[0];
  if (!suffix || Bun.stringWidth(text) <= width) return clip(text, width);
  const keep = Math.min(suffix.length, Math.floor(width / 2));
  return clip(text.slice(0, -suffix.length), width - keep) + suffix.slice(0, keep);
}

function category(row: Row) {
  return row.category === 'routine' ? 'Routine' : row.category === 'specific' ? 'Specific' : '—';
}

export function totals(report: Report): string {
  const { durationMs, cost } = report;
  const seconds = Math.round((durationMs ?? 0) / 1000);
  const time = durationMs === null ? 'unavailable'
    : `${Math.floor(seconds / 3600)}h ${Math.floor(seconds / 60) % 60}m ${seconds % 60}s`;
  const price = cost === null ? 'unavailable' : `USD ${amount.format(cost)}`;
  return `Full main sessions: ${time} · Estimated cost: ${price}`;
}

export function cell(text: string, width: number): string {
  const value = clip(text, width);
  return value + ' '.repeat(width - Bun.stringWidth(value));
}

export function patternLine(width: number, view: 'Pairs' | 'Combinations', combo?: Combination, rank = 0) {
  const prefix = width < 46 ? '' : String(combo ? rank : '#').padStart(4) + '  ';
  const sessions = String(combo?.refs.length ?? (width < 46 ? 'Sess.' : 'Sessions')).padStart(width < 46 ? 7 : 9);
  const tasks = String(combo?.tasks ?? 'Tasks').padStart(7);
  const bar = width >= 70 ? 10 : 0;
  const evidenceWidth = width >= 56 ? 11 + bar : 0;
  const room = width - prefix.length - tasks.length - sessions.length - evidenceWidth;
  const label = combo ? title(combo) : view === 'Combinations' ? 'Full combination' : 'Pair';
  const spans: Segment[] = [{ text: prefix, tone: 'muted' }, { text: cell(label, room) }];
  if (evidenceWidth) {
    const observed = combo?.evidence?.observed;
    if (bar) {
      if (combo) spans.push({ text: '  ' }, ...meter(observed ?? 0, combo.evidence?.tasks ?? 0, bar - 2, 'highlight'));
      else spans.push({ text: '  Coverage' });
    }
    spans.push({ text: String(combo ? observed ?? '—' : 'Observed').padStart(11), tone: 'highlight' });
  }
  spans.push({ text: tasks, tone: 'accent' }, { text: sessions });
  return line(spans);
}

// Format only visible rows. Keep the session count visible on narrow terminals.
export function tableLine(width: number, view: 'Main' | 'Subagents' | 'Unobserved', entry?: Row | Unobserved, rank = 0, tableWidth = width) {
  const row = entry && 'sessions' in entry ? entry : undefined;
  const number = entry ? String(rank) : '#';
  const marker = row?.review ? '!' : ' ';
  const prefix = `${marker}${number.padStart(4)}  `;
  const index: Segment = { text: prefix, tone: row?.review ? 'warning' : 'muted' };
  if (view === 'Unobserved') return line([index, { text: cell(entry ? title(entry) : 'Skill', width - prefix.length) }]);
  let counts = '';
  if (view !== 'Subagents' && tableWidth >= 74) counts = (row ? category(row) : 'Pattern').padStart(10);
  counts += (row ? String(row.sessions) : 'Sessions').padStart(9);
  if (width >= 46) counts += (row ? String(row.loads) : 'Loads').padStart(8);
  if (tableWidth >= 88) counts += (row ? String(row.shared) : 'Shared').padStart(10);
  const size = width - prefix.length - counts.length;
  return line([index, { text: cell(row?.name ?? 'Skill', size) + counts }]);
}

// Arrays, calendar ranges and progressively wrapped details share the same viewport.
export type LineDocument = {
  length: number;
  slice(start: number, end: number): Line[];
  ensure?(end: number): void;
};

export function detailDocument(source: Iterator<Line>): LineDocument {
  const lines: Line[] = [];
  return {
    length: Infinity,
    ensure(end) {
      // One line of lookahead distinguishes a full last page from a partial document.
      while (lines.length <= end && this.length === Infinity) {
        const next = source.next();
        if (next.done) this.length = lines.length;
        else lines.push(next.value);
      }
    },
    slice: (start, end) => lines.slice(start, end),
  };
}

export function trend(row: Row, width: number, period: { date: string }[]): LineDocument {
  let first = period[0]?.date, last = period.at(-1)?.date;
  let peak = 0;
  for (const date in row.daily) {
    if (!first || date < first) first = date;
    if (!last || date > last) last = date;
    peak = Math.max(peak, row.daily[date]);
  }
  if (!peak) return [];
  const scale = Math.min(52, width - 21) / peak;
  // ISO dates here are calendar labels, not instants. Step without local DST shifts.
  const day = 86_400_000;
  const newest = Date.parse(last!);
  const length = (newest - Date.parse(first)) / day + 1;
  return {
    length,
    slice(start, end) {
      const lines: Line[] = [];
      for (let i = start; i < Math.min(end, length); i++) {
        const date = new Date(newest - i * day).toISOString().slice(0, 10);
        const count = row.daily[date] ?? 0;
        const bar = '█'.repeat(count ? Math.max(1, Math.round(count * scale)) : 0);
        lines.push({ text: `${date}  ${String(count).padStart(6)}  ${bar}`, tone: count ? 'read' : 'muted' });
      }
      return lines;
    },
  };
}

function evidence(label: string, group: Evidence): string {
  return `${label}: ${group.bad}/${group.known} adverse/measured · ${group.unknown} unknown`;
}

function context(c: Comparison): string {
  const label = c.match === 'exact' ? 'Exact' : c.match === 'similar' ? 'Similar' : 'No match';
  return `${label} · ${indicators[c.indicator]} · ${c.project} · ${kinds[c.kind] ?? c.kind} · ${c.model} · ${c.agent ?? 'omp'}`;
}

export function skillList(skills: Skill[]) {
  return skills.map(s => `${s.name} (${source(s)})`).join(' + ') || 'none';
}

export type DetailWriter = {
  lines: Line[];
  flush(): Generator<Line>;
  add(text: string, tone?: Tone): void;
  section(title: string, note?: string): void;
  stat(label: string, value: string, tone?: Tone): void;
  summary(left: string, right: string): void;
};

export function detailWriter(width: number): DetailWriter {
  const lines: Line[] = [];
  let started = false;
  function* flush() {
    if (!lines.length) return;
    started = true;
    yield* lines;
    lines.length = 0;
  }
  function add(text: string, tone?: Tone) {
    for (const part of wrap(text, width)) lines.push({ text: part, tone });
  }
  function section(title: string, note = '') {
    if ((started || lines.length) && width >= 56) add('');
    note = plain(note);
    const gap = width - Bun.stringWidth(title) - Bun.stringWidth(note) - (note ? 2 : 1);
    if (gap < 2) return add(note ? `${title} · ${note}` : title, 'accent');
    lines.push(line([
      { text: title + ' ', tone: 'accent' }, { text: '─'.repeat(gap), tone: 'rule' },
      { text: note ? ' ' + note : '', tone: 'muted' },
    ]));
  }
  function aligned(left: string, right: string, leftTone: Tone, rightTone: Tone) {
    left = plain(left);
    right = plain(right);
    const gap = width - Bun.stringWidth(left) - Bun.stringWidth(right);
    if (gap < 2) {
      add(left, leftTone);
      add(right, rightTone);
    } else lines.push(line([{ text: left, tone: leftTone }, { text: ' '.repeat(gap) + right, tone: rightTone }]));
  }
  function stat(label: string, value: string, tone: Tone = 'normal') {
    aligned(label, value, 'muted', tone);
  }
  function summary(left: string, right: string) {
    aligned(`▌ ${left}`, right, 'accent', 'highlight');
  }
  return { lines, flush, add, section, stat, summary };
}

export function* details(entry: Entry, subagent: boolean, width: number): Generator<Line> {
  const { flush, add, section, stat, summary } = detailWriter(width);
  if ('skills' in entry) {
    summary(`Tasks: ${entry.tasks}`, `Main sessions: ${entry.refs.length}`);
    section('Sources');
    yield* flush();
    for (const member of entry.skills) {
      add(`${member.name} · ${member.sources.map(sourceLabel).join(', ')}`);
      yield* flush();
    }
    add('Each task counts once across all sources.', 'muted');
    if (entry.contrasts?.length) {
      section('Exact comparisons by source');
      add('The agent, project, task type, model and companion skills match. This does not prove causation.', 'muted');
      for (const c of entry.contrasts) {
        add(`${indicators[c.indicator]} · ${c.project} · ${kinds[c.kind] ?? c.kind} · ${c.model} · ${c.agent ?? 'omp'}`, 'accent');
        add(`Companion skills: ${skillList(c.companions)}`);
        add(`Adverse outcomes: ${c.withSkill.bad}/${c.withSkill.known} with ${c.omitted.name} (${source(c.omitted)}), ${c.baseline.bad}/${c.baseline.known} without it. Difference: ${points.format(c.delta)} percentage points.`);
        yield* flush();
      }
    }
    section('Session references', String(entry.refs.length));
    yield* flush();
    for (const ref of entry.refs) {
      add(ref, 'muted');
      yield* flush();
    }
    return;
  }
  if (Bun.stringWidth(entry.name) + '◇ Details · '.length > width) add(entry.name, 'accent');
  if (!('daily' in entry)) {
    summary('Unobserved', `${entry.sources.length} installed`);
    add('No loads in main sessions or subagents for this selection.', 'muted');
    section('Installed sources');
    for (const item of entry.sources) {
      add(source(item));
      yield* flush();
    }
    add('The skill may be new or the session history may be incomplete.', 'muted');
    return yield* flush();
  }
  const { sessions, shared, loads, via, impact } = entry;
  summary(`${subagent ? 'Subagent' : 'Main'} sessions: ${sessions}`, `Loads: ${loads}`);
  section('Sources', 'Sess.  Loads');
  for (const item of entry.sources) {
    stat(source(item), `${String(item.sessions).padStart(5)}  ${String(item.loads).padStart(5)}`, 'highlight');
    yield* flush();
  }
  section('Usage');
  stat('Shared sessions', String(shared));
  if (!subagent) stat('Pattern', entry.category ? category(entry) : 'Needs 10 main sessions');
  stat('Agent reads', String(via.read), 'read');
  stat('User commands', String(via.command), 'command');
  stat('Automatic', String(via.autoload), 'other');
  stat('Unknown method', String(via.unknown));
  if (impact) {
    section('Task quality', '3 Impact');
    stat('Observed tasks', `${impact.observed}/${impact.tasks}`, 'highlight');
    stat('Excluded from comparisons', String(entry.unassessed));
    if (entry.review) add('! Needs review · Open Impact for the exact comparison.', 'warning');
    if (!entry.sources.some(s => s.comparisons.length)) add('No comparable task groups yet.', 'muted');
  }
  yield* flush();
  for (const item of entry.sources) {
    if (!item.comparisons.length) continue;
    section('Comparisons', source(item));
    add('Exact: only this installation differs. A difference does not prove causation.', 'muted');
    for (const [i, c] of item.comparisons.entries()) {
      add(`#${i + 1} ${c.review ? '! Needs review · ' : ''}${context(c)}`, c.review ? 'warning' : 'accent');
      add(`Companion skills: ${skillList(c.companions)}`);
      add(evidence('With skill', c.withSkill));
      if (c.match === 'unmatched') {
        yield* flush();
        continue;
      }
      if (c.match === 'similar') {
        add('Routine skills also differ. This comparison cannot trigger a review.', 'warning');
        add(`Comparison skills: ${skillList(c.controlSkills)}`);
      }
      add(evidence('Without skill', c.baseline));
      add(c.delta === null ? 'Not enough data to compare groups.' : `Difference in adverse outcome rates: ${points.format(c.delta)} percentage points`);
      yield* flush();
    }
  }
  section('Session references', String(entry.refs.length));
  yield* flush();
  for (const ref of entry.refs) {
    add(ref, 'muted');
    yield* flush();
  }
  for (const item of entry.sources) {
    for (const [i, c] of item.comparisons.entries()) {
      if (!c.withSkill.refs.length && !c.baseline.refs.length) continue;
      add(`${source(item)} · #${i + 1} ${context(c)}`, c.review ? 'warning' : 'accent');
      for (const ref of c.withSkill.refs) {
        add(`With skill: ${ref}`);
        yield* flush();
      }
      for (const ref of c.baseline.refs) {
        add(`Without skill: ${ref}`);
        yield* flush();
      }
    }
  }
}
