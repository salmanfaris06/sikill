import type { Combination, Comparison, Evidence, Indicator, Report, Row, Skill } from './model';

export type Unobserved = { name: string; sources: Skill[] };
export type Entry = Row | Unobserved | Combination;
export type Tone = 'normal' | 'accent' | 'highlight' | 'muted' | 'warning' | 'error' | 'active' | 'selected' | 'read' | 'command' | 'other' | 'rule';
export type Segment = { text: string; tone?: Tone };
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

export function source(entry: Skill | Combination): string {
  if ('skills' in entry) return entry.skills.map(source).join(' + ');
  return entry.source === '?' ? 'Unknown' : entry.source.replace(/^lokal#/, 'local#');
}

export function shortSource(skill: Skill): string {
  return source(skill).replace(/#[a-f0-9]{10}$/, '');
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

export type SkillHint = { ordinal: number; sameProvider: boolean };

function numbered(label: string, width: number, hint: SkillHint) {
  const suffix = `[${hint.ordinal}]`;
  return cell(clip(label, width - suffix.length) + suffix, width);
}

export function skillCells(row: Row | undefined, hint: SkillHint | undefined, size: number, originWidth: number) {
  const name = row?.name ?? 'Skill';
  if (!originWidth) {
    if (!row || !hint) return cell(name, size);
    if (!hint.sameProvider) {
      const label = `${name}:${row.source === '?' ? '?' : shortSource(row)}`;
      if (Bun.stringWidth(label) <= size) return cell(label, size);
    }
    return numbered(name, size, hint);
  }
  const provider = row ? (hint?.sameProvider ? source(row) : shortSource(row)) : 'Source';
  const origin = row && hint && Bun.stringWidth(provider) > originWidth
    ? numbered(shortSource(row), originWidth, hint) : cell(provider, originWidth);
  return cell(name, size) + ' ' + origin;
}

export function patternLine(width: number, view: 'Pairs' | 'Combinations', member: (skill: Skill) => string, combo?: Combination, rank = 0) {
  const prefix = width < 46 ? '' : String(combo ? rank : '#').padStart(4) + '  ';
  const sessions = String(combo?.refs.length ?? (width < 46 ? 'Sess.' : 'Sessions')).padStart(width < 46 ? 7 : 9);
  const tasks = String(combo?.tasks ?? 'Tasks').padStart(7);
  const bar = width >= 70 ? 10 : 0;
  const evidenceWidth = width >= 56 ? 11 + bar : 0;
  const room = width - prefix.length - tasks.length - sessions.length - evidenceWidth;
  const label = combo ? combo.skills.map(member).join(' + ') : view === 'Combinations' ? 'Full combination' : 'Pair';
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
export function tableLine(width: number, view: 'Main' | 'Subagents' | 'Unobserved', entry?: Row | Unobserved, rank = 0, hint?: SkillHint, tableWidth = width) {
  const row = entry && 'sessions' in entry ? entry : undefined;
  const number = entry ? String(rank) : '#';
  const marker = row?.review ? '!' : ' ';
  const prefix = `${marker}${number.padStart(4)}  `;
  const index: Segment = { text: prefix, tone: row?.review ? 'warning' : 'muted' };
  if (view === 'Unobserved') return line([index, { text: cell(entry ? title(entry) : 'Skill', width - prefix.length) }]);
  const originWidth = width >= 64 ? Math.min(32, Math.max(15, Math.floor(width / 5))) : 0;
  let counts = '';
  if (view !== 'Subagents' && tableWidth >= 74) counts = (row ? category(row) : 'Pattern').padStart(10);
  counts += (row ? String(row.sessions) : 'Sessions').padStart(9);
  if (width >= 46) counts += (row ? String(row.loads) : 'Loads').padStart(8);
  if (tableWidth >= 88) counts += (row ? String(row.shared) : 'Shared').padStart(10);
  const size = width - prefix.length - originWidth - counts.length - 2;
  return line([index, { text: skillCells(row, hint, size, originWidth) + (originWidth ? ' ' : '  ') + counts }]);
}

export function trend(row: Row, width: number, period: { date: string }[]): Line[] {
  const observed = Object.keys(row.daily).sort();
  const first = observed[0], last = observed.at(-1);
  if (!last) return [];
  const start = period[0]?.date < first ? period[0].date : first;
  const end = (period.at(-1)?.date ?? '') > last ? period.at(-1)!.date : last;
  const peak = Object.values(row.daily).reduce((max, n) => Math.max(max, n), 1);
  const scale = Math.min(52, width - 21) / peak;
  const lines: Line[] = [];
  // ISO dates here are calendar labels, not instants. Step without local DST shifts.
  const from = Date.parse(start);
  for (let ms = Date.parse(end); ms >= from; ms -= 86_400_000) {
    const date = new Date(ms).toISOString().slice(0, 10);
    const count = row.daily[date] ?? 0;
    const bar = '█'.repeat(count ? Math.max(1, Math.round(count * scale)) : 0);
    lines.push({ text: `${date}  ${String(count).padStart(6)}  ${bar}`, tone: count ? 'read' : 'muted' });
  }
  return lines;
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

export function details(entry: Entry, subagent: boolean, width: number): Line[] {
  const lines: Line[] = [];
  function add(text: string, tone?: Line['tone']) {
    for (const part of wrap(text, width)) lines.push({ text: part, tone });
  }
  if ('skills' in entry) {
    add(`⊞ Tasks: ${entry.tasks} · Main sessions: ${entry.refs.length}`, 'highlight');
    for (const member of entry.skills) add(`${member.name} · ${source(member)}`);
    add('Each task counts once, even if a skill loads more than once.', 'muted');
    if (entry.contrasts?.length) {
      add('');
      add('⇄ Full combination vs. the same combination without one skill', 'accent');
      add('The agent, project, task type, model and companion skills match. This does not prove causation.', 'muted');
      for (const c of entry.contrasts) {
        add(`${indicators[c.indicator]} · ${c.project} · ${kinds[c.kind] ?? c.kind} · ${c.model} · ${c.agent ?? 'omp'}`, 'accent');
        add(`Adverse outcomes: ${c.withSkill.bad}/${c.withSkill.known} with the full combination, ${c.baseline.bad}/${c.baseline.known} without ${c.omitted.name} (${source(c.omitted)}). Difference: ${points.format(c.delta)} percentage points.`);
      }
    }
    add('');
    add('☷ Session references', 'accent');
    for (const ref of entry.refs) add(ref, 'muted');
    return lines;
  }
  if (Bun.stringWidth(entry.name) + '◇ Details · '.length > width) add(entry.name, 'accent');
  if ('sources' in entry) {
    add('○ No loads in main sessions or subagents for this selection.', 'warning');
    add(`▱ Installed sources: ${entry.sources.map(source).join(', ')}`, 'highlight');
    add('The skill may be new or the session history may be incomplete.');
    return lines;
  }
  add(`▱ Source: ${source(entry)}`, 'highlight');

  const { sessions, shared, loads, via, comparisons } = entry;
  add(`${subagent ? 'Subagent' : 'Main'} sessions: ${sessions} · Shared with other skills: ${shared} · Loads: ${loads}`);
  add(`Load method: user command ${via.command} · agent read ${via.read} · automatic ${via.autoload} · unknown ${via.unknown}`);
  if (!subagent) {
    add(entry.category === null ? 'Pattern unknown: fewer than 10 main sessions loaded any skills.'
      : `Pattern: ${category(entry)} · Routine if loaded in ≥80% of main sessions that loaded skills.`);
    add('');
    add('◎ Task quality', 'accent');
    add(`Tasks excluded from comparison: ${entry.unassessed}`);
    if (entry.impact) add(`Tasks with observed outcomes: ${entry.impact.observed}/${entry.impact.tasks}. See the Impact tab (3) for details.`, 'muted');
    if (entry.review) add('! Needs review: each group has ≥10 measured tasks and the adverse outcome rate is ≥20 percentage points higher with this skill.', 'warning');
    if (!comparisons.length) add('No comparable task groups yet.');
    else {
      add('Exact: only this skill differs. A difference does not prove causation.', 'muted');
      for (const [i, c] of comparisons.entries()) {
        add('');
        add(`#${i + 1} ${c.review ? '! Needs review · ' : ''}${context(c)}`, c.review ? 'warning' : 'accent');
        add(`Companion skills: ${skillList(c.companions)}`);
        add(evidence('With skill', c.withSkill));
        if (c.match === 'unmatched') continue;
        if (c.match === 'similar') {
          add('Routine skills also differ. This comparison cannot trigger a review.', 'warning');
          add(`Comparison skills: ${skillList(c.controlSkills)}`);
        }
        add(evidence('Without skill', c.baseline));
        add(c.delta === null ? 'Not enough data to compare groups.' : `Difference in adverse outcome rates: ${points.format(c.delta)} percentage points`);
      }
    }
  }
  add('');
  add('☷ Session references', 'accent');
  for (const ref of entry.refs) add(ref, 'muted');
  if (!subagent) {
    for (const [i, c] of comparisons.entries()) {
      if (!c.withSkill.refs.length && !c.baseline.refs.length) continue;
      add(`#${i + 1} ${context(c)}`, c.review ? 'warning' : 'accent');
      for (const ref of c.withSkill.refs) add(`With skill: ${ref}`);
      for (const ref of c.baseline.refs) add(`Without skill: ${ref}`);
    }
  }
  return lines;
}
