import type { ActivityDay, ActivityProject, ActivitySession, Report } from './model';
import { cell, details, source, tableLine, title, totals, wrap, type Entry, type Line } from './view';
import { combinationEvidence, impactDetails, impactLine } from './impact-view';

export const tabs = {
  o: 'Overview', i: 'Impact', '1': 'Ranking', '2': 'Subagents', '3': 'Unobserved', '4': 'Needs review',
  '5': 'Pairs', '6': 'Non-routine', '7': 'Combinations', '8': 'Daily', '9': 'Projects', s: 'Sessions', a: 'Stats',
};
export type Tab = keyof typeof tabs;
export const order: Tab[] = ['o', 'i', '1', '8', '9', 's', 'a', '2', '3', '4', '5', '6', '7'];
export type Item = Entry | ActivityDay | ActivityProject | ActivitySession;

export function items(r: Report, tab: Tab): Item[] {
  switch (tab) {
    case 'i': return r.main.toSorted((a, b) => Number(b.review) - Number(a.review)
      || b.impact!.observed - a.impact!.observed || b.impact!.tasks - a.impact!.tasks);
    case '2': return r.subagents;
    case '3': return r.unused;
    case '4': return r.main.filter(row => row.review);
    case '5': return r.pairs;
    case '6': return r.mainSessions < 10 ? [] : r.pairs.filter(pair => !pair.hasRoutine);
    case '7': return r.combinations;
    case '8': return r.activity.daily.toReversed();
    case '9': return r.activity.projects;
    case 's': return r.activity.sessions;
    case 'a': return [];
    default: return r.main;
  }
}

export function emptyMessage(r: Report, tab: Tab) {
  switch (tab) {
    case '2': return 'No subagent skill loads. Press d to change the period.';
    case '3': return 'All installed skills were observed, or the inventory is empty.';
    case '4': return r.main.some(row => row.comparisons.some(c => c.match === 'exact' && c.baseline.known >= 10 && c.withSkill.known >= 10))
      ? 'No differences reached the review threshold.'
      : 'Not enough evidence. Each matched group needs at least 10 measured tasks.';
    case '5': return 'No two skills were loaded in the same task.';
    case '6': return r.mainSessions < 10 ? 'Identifying routine skills requires 10 main sessions with skill loads.' : 'No pairs of non-routine skills.';
    case '7': return 'No tasks with multiple skills.';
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
  return !('date' in b || 'project' in b) && title(a) === title(b) && source(a) === source(b);
}

export function matches(item: Item, needle: string) {
  if (label(item).toLowerCase().includes(needle)) return true;
  if ('project' in item && item.project.toLowerCase().includes(needle)) return true;
  return 'skills' in item && item.skills.some(skill => skill.name.toLowerCase().includes(needle));
}

const pad = (number: number) => String(number).padStart(2, '0');
function time(at: number) {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function rowText(width: number, tab: Tab, item?: Item, rank = 0) {
  if (tab === 'i') return impactLine(width, item && 'daily' in item ? item : undefined);
  const count = (value: number | undefined, name: string) => String(value ?? name).padStart(7);
  if (tab === '8') {
    const d = item as ActivityDay | undefined;
    const rest = width >= 58 ? count(d?.via.read, 'Agent') + count(d?.via.command, 'User') + count(d ? d.via.autoload + d.via.unknown : undefined, 'Other') : '';
    const peak = d?.loads ? `${pad(d.hours.indexOf(Math.max(...d.hours)))}:00` : '—';
    return cell(d?.date ?? 'Date', width - rest.length - 21) + count(d?.sessions, 'Sess.') + rest + count(d?.loads, 'Loads') + (d ? peak : 'Peak').padStart(7);
  }
  if (tab === '9') {
    const p = item as ActivityProject | undefined;
    const size = Math.floor((width - 14) * 0.5);
    return cell(p?.project ?? 'Project', size) + ' ' + cell(p?.skills[0]?.name ?? 'Top skill', width - size - 15) + count(p?.sessions, 'Sess.') + count(p?.loads, 'Loads');
  }
  if (tab === 's') {
    const s = item as ActivitySession | undefined;
    const stamp = width >= 60 ? cell(s ? time(s.last) : 'Last load', 18) : '';
    const n = Math.floor((width - stamp.length - 7) * 0.4);
    return stamp + cell(s?.project ?? 'Project', n) + ' ' + cell(s ? s.skills.map(skill => skill.name).join(', ') : 'Skills', width - stamp.length - n - 8) + count(s?.loads, 'Loads');
  }
  return tableLine(width, tab === 'o' ? 0 : Number(tab) - 1, item as Entry | undefined, rank);
}

export function detailLines(item: Item, tab: Tab, width: number): Line[] {
  if (tab === 'i' && 'daily' in item) return impactDetails(item, width);
  if (!('date' in item || 'project' in item)) {
    const lines = details(item, tab === '2', width);
    if ('skills' in item && item.evidence) {
      const description = tab === '7' ? 'Full set of skills loaded in one task.' : 'This pair also counts when the task includes other skills.';
      const summary = combinationEvidence(item.evidence, width);
      const scope = wrap(description, width).map(text => ({ text, tone: 'muted' as const }));
      return [...scope, ...summary, ...lines];
    }
    return lines;
  }
  const lines: Line[] = [];
  function add(text: string, tone?: Line['tone']) {
    for (const part of wrap(text, width)) lines.push({ text: part, tone });
  }
  if ('id' in item) {
    add(`Project: ${item.project} · Loads: ${item.loads}`);
    add(`${time(item.first)} – ${time(item.last)} (local time)`, 'muted');
    add(`Session ID: ${item.id}`, 'muted');
  } else add(`Loads: ${item.loads} · Main sessions: ${item.sessions}`);
  if ('date' in item) {
    const { read, command, autoload, unknown } = item.via;
    add(`Agent ${read} · User ${command} · Automatic ${autoload} · Unknown ${unknown}`, 'muted');
    if (!item.loads) return lines;
    const peak = Math.max(...item.hours);
    add(`Hourly loads (local time) · peak ${peak}`, 'accent');
    item.hours.forEach((value, hour) => {
      const bar = value ? '█'.repeat(Math.max(1, Math.round(Math.min(60, width - 15) * value / peak))) : '';
      add(`${pad(hour)}:00  ${String(value).padStart(5)}  ${bar}`, value === peak ? 'command' : value ? 'read' : 'muted');
    });
  }
  add('Skills by load count', 'accent');
  for (const skill of item.skills) add(`${String(skill.loads).padStart(5)}  ${skill.name} · ${source(skill)}`);
  return lines;
}

export function helpLines(report: Report, width: number, motion: boolean): Line[] {
  const lines: Line[] = [];
  const add = (text: string, tone?: Line['tone']) => {
    for (const part of wrap(text, width)) lines.push({ text: part, tone });
  };
  add(order.map(key => `${key} ${tabs[key]}`).join('  ·  '), 'accent');
  add('← → or Tab switch tabs · ↑ ↓ select · PgUp/PgDn scroll · Home/End jump');
  add('Enter details · t skill trend · / search list · Esc go back or clear search');
  add('d period · p project · r rescan · q quit');
  add(`m motion: ${motion ? 'on' : 'off'} · Use --no-motion to start without animations.`);
  add('Report scope', 'accent');
  add('The chart counts skill loads in main sessions. Ranking counts unique sessions per skill. Search filters only the list.');
  add('A load does not prove that the agent followed a skill or that it affected the outcome. Tab 4 requires an exact match.');
  add('Impact: press i, select a skill and press Enter for coverage, outcomes, task metrics and recommendations. Tabs 5–7 show evidence for pairs and combinations.');
  add('Exploratory comparisons match project, task type and model. Other skills may differ. Only exact matches can trigger a review.');
  add(totals(report));
  add('Duration and estimated cost cover entire main sessions with a task or load in this period. They are not per-skill costs.');
  add(`Scan warnings across all projects and periods: ${report.warnings}. Incomplete sessions with matching loads (including subagents): ${report.incompleteSessions}.`, 'warning');
  return lines;
}
