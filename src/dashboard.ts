import type { ActivityDay, ActivityProject, ActivitySession, Combination, Report, Row } from './model';
import type { LocalFile } from './inspect';
import { dateKey } from './activity';
import { minimumMeasured } from './impact';
import { cell, details, detailWriter, fitIdentifier, line, patternLine, source, tableLine, title, totals, wrap, type Entry, type Line, type Segment, type Unobserved } from './view';
import { combinationEvidence, impactDetails, impactLine } from './impact-view';

export const tabs = {
  '1': { name: 'Overview', icon: '◫', views: ['Overview'] },
  '2': { name: 'Skills', icon: '≡', views: ['Main', 'Subagents', 'Unobserved'] },
  '3': { name: 'Impact', icon: '◎', views: ['Impact'] },
  '4': { name: 'Activity', icon: '▥', views: ['Daily', 'Projects', 'Sessions'] },
  '5': { name: 'Patterns', icon: '⇄', views: ['Pairs', 'Combinations'] },
} as const;
export type Tab = keyof typeof tabs;
export type View = typeof tabs[Tab]['views'][number];
export const order = Object.keys(tabs) as Tab[];
export type Item = Entry | ActivityDay | ActivityProject | ActivitySession;

function conflicts<T>(items: Iterable<T>, label: (item: T) => string): Set<T> {
  const first = new Map<string, T>();
  const duplicates = new Set<T>();
  for (const item of items) {
    const key = label(item);
    const previous = first.get(key);
    if (previous === undefined) first.set(key, item);
    else duplicates.add(previous).add(item);
  }
  return duplicates;
}

const projectName = (id: string) => id.replace(/#[a-f0-9]{8}$/, '');

export type DisplayNames = { project: (id: string) => string };

export function displayNames(report: Report): DisplayNames {
  const projects = conflicts(report.projects, projectName);
  return { project: id => projects.has(id) ? id : projectName(id) };
}

export const overviewLimit = 15;
export type OverviewStats = { review: number; unobserved: Unobserved[] };

export function overviewStats(report: Report): OverviewStats {
  const used = new Set<string>();
  let review = 0;
  for (const row of report.main) {
    used.add(row.name);
    if (row.review) review++;
  }
  for (const row of report.subagents) used.add(row.name);
  const byName = new Map<string, Unobserved>();
  // The inventory is already alphabetical and scoped to the selected project.
  for (const skill of report.unused) {
    if (used.has(skill.name)) continue;
    const group = byName.get(skill.name);
    if (group) group.sources.push(skill);
    else byName.set(skill.name, { name: skill.name, sources: [skill] });
  }
  return { review, unobserved: [...byName.values()] };
}

export function items(r: Report, view: View, filtered: boolean, unused: Unobserved[]): Item[] {
  switch (view) {
    case 'Overview': return r.main.slice(0, overviewLimit);
    case 'Main': return r.main;
    case 'Subagents': return r.subagents;
    case 'Unobserved': return unused;
    case 'Impact': {
      const rows = filtered ? r.main.filter(row => row.review) : r.main.slice();
      return rows.sort((a, b) => Number(b.review) - Number(a.review)
        || b.impact!.observed - a.impact!.observed || b.impact!.tasks - a.impact!.tasks);
    }
    case 'Daily': return r.activity.daily.toReversed();
    case 'Projects': return r.activity.projects;
    case 'Sessions': return r.activity.sessions;
    case 'Pairs': return !filtered ? r.pairs : r.mainSessions < 10 ? [] : r.pairs.filter(pair => !pair.hasRoutine);
    case 'Combinations': return r.combinations;
  }
}

export function emptyMessage(r: Report, view: View, filtered: boolean) {
  if (filtered && view === 'Impact') {
    return r.main.some(row => row.impact?.recommendation === 'retain')
      ? 'No differences reached the review threshold. Press f for all skills.'
      : `Not enough evidence. Each matched group needs at least ${minimumMeasured} measured tasks.`;
  }
  switch (view) {
    case 'Subagents': return 'No subagent skill loads. Press d to change the period.';
    case 'Unobserved': return 'All installed skills were observed, or the inventory is empty.';
    case 'Pairs':
      if (!filtered) return 'No tasks loaded two different skill names.';
      return r.mainSessions < 10 ? 'Identifying routine skills requires 10 main sessions with skill loads.' : 'No pairs of non-routine skills. Press f for all pairs.';
    case 'Combinations': return 'No tasks loaded two different skill names.';
    default: return 'No skill loads in main sessions. Press d to change the period.';
  }
}

export function label(item: Item) {
  if ('date' in item) return item.date;
  if ('id' in item) return item.id;
  if ('project' in item) return item.project;
  return title(item);
}

export function sameItem(a: Item, b: Item) {
  if ('date' in a) return 'date' in b && a.date === b.date;
  if ('id' in a) return 'id' in b && a.id === b.id;
  if ('project' in a) return 'project' in b && a.project === b.project;
  if ('sources' in a) return 'sources' in b && a.name === b.name;
  return 'refs' in b && 'skills' in b && title(a) === title(b);
}

// A new report, view or review filter replaces the list and its search index together.
export function searchList(list: Item[]) {
  const fields = new Map<Item, string[]>();
  let previous = '';
  let results = list;
  return (value: string) => {
    const needle = value.trim().toLowerCase();
    if (needle === previous) return results;
    const candidates = needle.startsWith(previous) ? results : list;
    previous = needle;
    results = needle ? candidates.filter(item => {
      let values = fields.get(item);
      if (!values) {
        values = [label(item).toLowerCase()];
        if ('id' in item) values.push(item.project.toLowerCase());
        if ('skills' in item && !('refs' in item)) {
          for (const skill of item.skills) values.push(skill.name.toLowerCase());
        }
        fields.set(item, values);
      }
      for (const field of values) if (field.includes(needle)) return true;
      return false;
    }) : list;
    return results;
  };
}

const pad = (number: number) => String(number).padStart(2, '0');
function time(at: number) {
  const d = new Date(at);
  return `${dateKey(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function dayLine(width: number, day?: ActivityDay) {
  const peak = day?.loads ? Math.max(...day.hours) : 0;
  const quiet = day && !day.loads;
  const date = day?.date ?? 'Date';
  const methods = width >= 58;
  const hours = width >= 74;
  const weekday = width >= 79 || (!hours && width >= 54);
  const name = weekday && day ? `${date}  ${weekdays[new Date(date).getUTCDay()]}` : date;
  const columns: Segment[] = [
    { text: cell(name, width - (methods ? 37 : 21) - (hours ? 24 : 0)), tone: quiet ? 'muted' : undefined },
  ];
  if (hours) {
    let chart = '';
    if (day) {
      for (const n of day.hours) chart += n ? '▁▂▃▄▅▆▇█'[Math.ceil(8 * n / peak) - 1] : '·';
    } else chart = '00    06    12    18  23';
    columns.push({ text: chart, tone: quiet ? 'rule' : 'highlight' });
  }
  columns.push({ text: String(day?.sessions ?? 'Sess.').padStart(methods ? 6 : 7) });
  if (methods) {
    columns.push(
      { text: String(day?.via.read ?? 'Agent').padStart(6), tone: 'read' },
      { text: String(day?.via.command ?? 'User').padStart(6), tone: 'command' },
      { text: String(day ? day.via.autoload + day.via.unknown : 'Other').padStart(6), tone: 'other' },
    );
  }
  columns.push(
    { text: String(day?.loads ?? 'Loads').padStart(methods ? 6 : 7), tone: 'accent' },
    { text: (day ? peak ? `${pad(day.hours.indexOf(peak))}:00` : '—' : 'Peak').padStart(7), tone: 'muted' },
  );
  return line(columns);
}

export function rowText(width: number, view: View, names: DisplayNames, item?: Item, rank = 0, tableWidth = width) {
  const row = item && 'daily' in item ? item : undefined;
  if (view === 'Impact') return impactLine(width, row);
  const count = (value: number | undefined, name: string) => String(value ?? name).padStart(7);
  if (view === 'Daily') return dayLine(width, item as ActivityDay | undefined);
  if (view === 'Projects') {
    const p = item as ActivityProject | undefined;
    const size = Math.floor((width - 14) * 0.5);
    const project = p ? fitIdentifier(names.project(p.project), size) : 'Project';
    return line([
      { text: cell(project, size) + ' ' },
      { text: cell(p?.skills[0]?.name ?? 'Top skill', width - size - 15), tone: 'muted' },
      { text: count(p?.sessions, 'Sess.'), tone: 'highlight' },
      { text: count(p?.loads, 'Loads'), tone: 'accent' },
    ]);
  }
  if (view === 'Sessions') {
    const s = item as ActivitySession | undefined;
    const stamp = width >= 60 ? cell(s ? time(s.last) : 'Last load', 18) : '';
    const n = Math.floor((width - stamp.length - 7) * 0.4);
    const project = s ? fitIdentifier(names.project(s.project), n) : 'Project';
    return line([
      { text: stamp, tone: 'highlight' },
      { text: cell(project, n) + ' ' },
      { text: cell(s ? s.skills.map(skill => skill.name).join(', ') : 'Skills', width - stamp.length - n - 8), tone: 'muted' },
      { text: count(s?.loads, 'Loads'), tone: 'accent' },
    ]);
  }
  if (view === 'Pairs' || view === 'Combinations') {
    return patternLine(width, view, item as Combination | undefined, rank);
  }
  return tableLine(width, view === 'Overview' ? 'Main' : view, item as Row | Unobserved | undefined, rank,
    view === 'Overview' ? width : tableWidth);
}

export function* detailLines(item: Item, view: View, width: number): Generator<Line> {
  if (view === 'Impact' && 'daily' in item) return yield* impactDetails(item, width);
  if (!('date' in item || 'project' in item)) {
    const lines = details(item, view === 'Subagents', width);
    if ('skills' in item && item.evidence) {
      const first = lines.next();
      if (!first.done) yield first.value;
      const description = view === 'Combinations' ? 'Full set of skills loaded in one task.' : 'This pair also counts when the task includes other skills.';
      for (const text of wrap(description, width)) yield { text, tone: 'muted' };
      yield* combinationEvidence(item.evidence, width);
    }
    return yield* lines;
  }
  const { flush, add, section, stat, summary } = detailWriter(width);
  if ('id' in item) {
    summary(`Loads: ${item.loads}`, 'Local time');
    add(`Project: ${item.project}`);
    add(`Session ID: ${item.id}`, 'muted');
    stat('First load', time(item.first));
    stat('Last load', time(item.last));
  } else {
    if ('project' in item && Bun.stringWidth(item.project) + '◇ Details · '.length > width) add(item.project, 'accent');
    summary(`Loads: ${item.loads}`, `Main sessions: ${item.sessions}`);
  }
  if ('date' in item) {
    const { read, command, autoload, unknown } = item.via;
    if (!item.loads) {
      add('No skill loads on this date.', 'muted');
      return yield* flush();
    }
    add(`Agent ${read} · User ${command} · Automatic ${autoload} · Unknown ${unknown}`, 'muted');
    const peak = Math.max(...item.hours);
    section(`Hourly loads · peak ${peak}`, 'Local time');
    for (const [hour, value] of item.hours.entries()) {
      const bar = value ? '█'.repeat(Math.max(1, Math.round(Math.min(60, width - 15) * value / peak))) : '';
      add(`${pad(hour)}:00  ${String(value).padStart(5)}  ${bar}`, value === peak ? 'command' : value ? 'read' : 'muted');
      yield* flush();
    }
  }
  section('Skills by load count', 'Loads');
  yield* flush();
  for (const skill of item.skills) {
    stat(`${skill.name} · ${source(skill)}`, String(skill.loads));
    yield* flush();
  }
}

export function warningDetails(group: Report['diagnostics'][number], width: number, file?: LocalFile): Line[] {
  const { lines, summary, section, add } = detailWriter(width);
  const count = file?.count ?? group.count;
  summary(group.agent ?? 'Skills', `${count} warning${count === 1 ? '' : 's'}`);
  add(`! ${group.issue}`, 'warning');
  if (file) {
    add(file.label, 'highlight');
    if (file.reason) add(file.reason);
  }
  section('Report impact');
  add(group.impact);
  section('Suggested action');
  add(group.action);
  if (!file) add('Start Sikill with --inspect to locate affected files locally.', 'muted');
  return lines;
}

export function helpLines(report: Report, width: number, motion: boolean): Line[] {
  const lines: Line[] = [];
  const add = (text: string, tone?: Line['tone']) => {
    for (const part of wrap(text, width)) lines.push({ text: part, tone });
  };
  add('◫ Views', 'accent');
  for (const key of order) {
    const { name, views } = tabs[key];
    add(`${key} ${name}${views.length > 1 ? ': ' + views.join(' · ') : ''}`);
  }
  add('');
  add('↔ Navigation', 'accent');
  add('← → switch tabs · Tab / Shift+Tab next / previous view');
  add('f toggles Needs review in Impact or excludes routine skill names in Pairs.');
  add('↑ ↓ select · PgUp/PgDn scroll · Home/End jump');
  add('Enter details · t skill trend · / search list · Esc back or clear search');
  add('4 Activity · Enter on a date for hourly loads');
  add('d period · p project · w scan diagnostics · r rescan · q quit');
  add('With --inspect: Enter lists affected locations, then opens details. o opens the parent folder. c copies the full path.', 'muted');
  add(`m motion: ${motion ? 'on' : 'off'} · Use --no-motion to start without animations.`, 'muted');
  add('');
  add('◎ Report scope', 'accent');
  add(`Overview shows daily loads and the top ${overviewLimit} skills by unique main sessions. Press 2 for the full ranking. Search filters only the current list.`);
  add('Last 7d shows daily unique sessions, oldest first. Each skill has its own scale. A dot means zero. Press t for exact counts.');
  add('Unobserved lists each installed skill once. A load from any source, including a subagent, removes that name from the list.');
  add('Skills, Impact and Patterns group sources by name. Press Enter for sources. Each Impact recommendation comes from one source.');
  add('A load does not prove that the agent followed a skill or that it affected the outcome.');
  add('Impact: press 3, select a skill and press Enter for coverage, outcomes, task metrics and recommendations. Press 5 for pair and combination evidence.');
  add('Exploratory comparisons match agent, project, task type and model. Other skills may differ. Only exact matches can trigger a review.');
  add('');
  add(`◷ ${totals(report)}`, 'highlight');
  add('Duration and estimated cost cover entire main sessions with a task or load in this period. They are not per-skill costs.');
  const issues = report.warnings || report.incompleteSessions;
  add(`${issues ? '!' : '✓'} Scan warnings across all projects and periods: ${report.warnings}. Incomplete sessions with matching loads (including subagents): ${report.incompleteSessions}.`, issues ? 'warning' : 'muted');
  if (report.agents) {
    add('');
    add('Local agents · all history', 'accent');
    add('Run sikill --agents for all sources. Use --agent ID to filter the scan.', 'muted');
    const found = report.agents.filter(agent => agent.status !== 'not-found');
    if (!found.length) add('No local data found. Use --sessions to import a transcript.');
    for (const agent of found) {
      add(`${agent.id} · ${agent.status === 'observed' ? `${agent.loads} loads` : agent.status.replace('-', ' ')}`);
    }
  }
  return lines;
}
