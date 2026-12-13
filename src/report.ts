import type { Combination, Comparison, Days, Evidence, Indicator, Installation, Report, Row, Skill, Snapshot, Task } from './model';
import { activity } from './activity';
import { emptySummary, explore, finishImpact, recordImpact, recordOutcomes } from './impact';

const indicators: Indicator[] = ['testCommand', 'tests', 'lint', 'typecheck', 'build', 'correction'];
const identity = (skill: Skill) => `${skill.name}:${skill.source}`;

function dateKey(time: number): string {
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function newRow(name: string): Row {
  return {
    name, sources: [], category: null, sessions: 0, shared: 0, loads: 0, unassessed: 0, review: false,
    via: { read: 0, command: 0, autoload: 0, unknown: 0 }, daily: {}, refs: [],
  };
}

type Group = {
  agent?: string;
  members: Installation[];
  combination?: Combination;
  project: string;
  kind: string;
  model: string;
  size: number;
  counts: Map<Indicator, { bad: number; known: number; refs: Set<string> }>;
};

function record(group: Group, task: Task, session: string) {
  group.size++;
  for (const indicator of indicators) {
    const bad = task.outcomes[indicator];
    if (bad === undefined) continue;
    let count = group.counts.get(indicator);
    if (!count) {
      count = { bad: 0, known: 0, refs: new Set() };
      group.counts.set(indicator, count);
    }
    count.known++;
    if (bad) count.bad++;
    count.refs.add(session);
  }
}

function evidence(group: Group | undefined, indicator: Indicator): Evidence {
  const count = group?.counts.get(indicator);
  const known = count?.known ?? 0;
  return { bad: count?.bad ?? 0, known, unknown: (group?.size ?? 0) - known, refs: count ? [...count.refs] : [] };
}

function labels(rows: Installation[]): Skill[] {
  return rows.map(({ name, source }) => ({ name, source }));
}

function compare(row: Installation, group: Group, baseline: Group | undefined, match: Comparison['match'], combination?: Combination) {
  const companions = labels(group.members.filter(member => member !== row));
  const controlSkills = baseline ? labels(baseline.members) : [];
  for (const indicator of indicators) {
    if (!group.counts.has(indicator) && !baseline?.counts.has(indicator)) continue;
    const a = evidence(group, indicator);
    const b = evidence(baseline, indicator);
    // Cross multiplication keeps an exact 20-point difference on the inclusive boundary.
    const difference = a.bad * b.known - b.bad * a.known;
    const denominator = a.known * b.known;
    const result: Comparison = {
      match, companions, controlSkills, agent: group.agent,
      project: group.project, model: group.model, kind: group.kind, indicator,
      withSkill: a, baseline: b, delta: denominator ? 100 * difference / denominator : null,
      review: match === 'exact' && a.known >= 10 && b.known >= 10 && 5 * difference >= denominator,
    };
    row.comparisons.push(result);
    if (combination && result.delta !== null) {
      (combination.contrasts ??= []).push({
        omitted: { name: row.name, source: row.source }, companions, agent: group.agent,
        project: group.project, kind: group.kind, model: group.model, indicator,
        withSkill: { known: a.known, bad: a.bad }, baseline: { known: b.known, bad: b.bad }, delta: result.delta,
      });
    }
  }
}

// Members are sorted by identity, independent of the order in which skills loaded.
function signature(members: Installation[]) {
  return members.map(identity).join('|');
}

function compareCohort(groups: Map<string, Group>) {
  explore(groups);
  const bySpecific = new Map<string, Group[]>();
  for (const group of groups.values()) {
    const key = signature(group.members.filter(row => row.category !== 'routine'));
    const list = bySpecific.get(key);
    if (list) list.push(group);
    else bySpecific.set(key, [group]);
  }
  for (const group of groups.values()) {
    for (const row of group.members) {
      const companions = group.members.filter(member => member !== row);
      const exact = groups.get(signature(companions));
      if (exact) compare(row, group, exact, 'exact', group.combination);
      const key = signature(companions.filter(member => member.category !== 'routine'));
      let found = false;
      for (const other of bySpecific.get(key) ?? []) {
        if (other === exact || other.members.includes(row)) continue;
        compare(row, group, other, 'similar');
        found = true;
      }
      if (!exact && !found) compare(row, group, undefined, 'unmatched');
    }
  }
}

function countSet(index: Map<string, Combination>, members: Installation[][], main: Map<string, Row>, session: string, task: Task, incomplete: boolean) {
  const key = members.map(rows => rows[0].name).join('|');
  let combo = index.get(key);
  if (!combo) {
    const skills: Combination['skills'] = members.map(rows => ({ name: rows[0].name, sources: [] }));
    combo = { skills, tasks: 0, refs: [], hasRoutine: skills.some(skill => main.get(skill.name)!.category === 'routine') };
    index.set(key, combo);
  }
  for (let i = 0; i < members.length; i++) {
    const sources = combo.skills[i].sources;
    for (const row of members[i]) if (!sources.includes(row.source)) sources.push(row.source);
  }
  const summary = combo.evidence ??= emptySummary();
  recordOutcomes(summary, task, incomplete);
  combo.tasks = summary.tasks;
  // The scan consumes all tasks of a unique session consecutively.
  if (combo.refs.at(-1) !== session) combo.refs.push(session);
  return combo;
}

function frequent(index: Map<string, Combination>) {
  return [...index.values()].sort((a, b) => b.tasks - a.tasks || b.refs.length - a.refs.length);
}

function rank(rows: Map<string, Row>) {
  return [...rows.values()].sort((a, b) => b.sessions - a.sessions || b.loads - a.loads ||
    a.name.localeCompare(b.name));
}

export function buildReport(snapshot: Snapshot, days: Days, project: string | null, now = Date.now()): Report {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const from = days ? midnight.setDate(midnight.getDate() - days + 1) : -Infinity;
  const inRange = (at: number) => at >= from && at <= now;
  const main = new Map<string, Row>();
  const subagents = new Map<string, Row>();
  const projects = new Set<string>();
  const cohorts = new Map<string, Map<string, Group>>();
  const pairs = new Map<string, Combination>();
  const combinations = new Map<string, Combination>();
  const coverage = { ...emptySummary(), eligible: 0 };
  const selected: Snapshot['sessions'] = [];
  const installations = new Map<string, Installation>();
  const subagentInstallations = new Map<string, Installation>();
  const activeSources = new Set<Installation>();
  let mainSessions = 0;
  const observed = new Set<string>();
  const seen = new Set<string>();
  let cost: number | null = null;
  let durationMs: number | null = null;
  let incompleteSessions = 0;

  for (const session of snapshot.sessions) {
    projects.add(session.project);
    if (project !== null && project !== session.project) continue;
    const id = session.id;
    if (seen.has(id)) continue;
    seen.add(id);
    const rows = session.subagent ? subagents : main;
    const sources = session.subagent ? subagentInstallations : installations;
    const active = new Map<Row, Set<string>>();
    activeSources.clear();
    for (const load of session.loads) {
      if (!inRange(load.at)) continue;
      const key = identity(load);
      let row = rows.get(load.name);
      if (!row) {
        row = newRow(load.name);
        rows.set(load.name, row);
      }
      let source = sources.get(key);
      if (!source) {
        source = { name: load.name, source: load.source, sessions: 0, loads: 0, category: null, comparisons: [], exploratory: [] };
        sources.set(key, source);
        row.sources.push(source);
      }
      source.loads++;
      activeSources.add(source);
      observed.add(load.source === '?' ? key : load.source);
      let dates = active.get(row);
      if (!dates) {
        dates = new Set();
        active.set(row, dates);
        row.refs.push(id);
        row.sessions++;
      }
      row.loads++;
      row.via[load.via]++;
      const date = dateKey(load.at);
      if (!dates.has(date)) {
        row.daily[date] = (row.daily[date] ?? 0) + 1;
        dates.add(date);
      }
    }
    for (const source of activeSources) source.sessions++;
    if (active.size > 1) for (const row of active.keys()) row.shared++;
    if (active.size && session.incomplete) incompleteSessions++;
    if (session.subagent) continue;
    if (active.size) mainSessions++;
    if (active.size || session.tasks.some(task => inRange(task.at))) {
      selected.push(session);
      if (session.cost !== null) cost = (cost ?? 0) + session.cost;
      if (session.durationMs !== null) durationMs = (durationMs ?? 0) + session.durationMs;
    }
  }

  if (mainSessions >= 10) {
    const category = (sessions: number) => sessions * 5 >= mainSessions * 4 ? 'routine' : 'specific';
    for (const row of main.values()) row.category = category(row.sessions);
    for (const source of installations.values()) source.category = category(source.sessions);
  }
  for (const session of selected) {
    for (const task of session.tasks) {
      const first = task.firstLoad;
      if (first === null) {
        // A task after a previous load can still use that skill without reading it again.
        if (!inRange(task.at) || (session.loads.length && session.loads[0].at <= task.at)) continue;
      }
      const unique = new Set<string>();
      if (first !== null) {
        // Never compare only the in-window fragment of a task's skill set.
        let inWindow = true;
        for (let i = first; i < first + task.loadCount; i++) {
          const load = session.loads[i];
          if (!inRange(load.at)) { inWindow = false; break; }
          unique.add(identity(load));
        }
        if (!inWindow) continue;
      }
      const members = [...unique].sort().map(key => installations.get(key)!);
      const { model, kind } = task;
      const comparable = !session.incomplete && !!model && !!kind && session.project !== '?';
      if (members.length && recordOutcomes(coverage, task, session.incomplete) && comparable) coverage.eligible++;
      for (const source of members) recordOutcomes(source.evidence ??= emptySummary(), task, session.incomplete);
      let combination: Combination | undefined;
      if (members.length === 1) {
        recordImpact(main.get(members[0].name)!, task, session.incomplete, comparable);
      } else if (members.length > 1) {
        const byName = [...Map.groupBy(members, source => source.name).values()];
        if (byName.length > 1) combination = countSet(combinations, byName, main, session.id, task, session.incomplete);
        for (let i = 0; i < byName.length; i++) {
          recordImpact(main.get(byName[i][0].name)!, task, session.incomplete, comparable);
          for (let j = i + 1; j < byName.length; j++) {
            countSet(pairs, [byName[i], byName[j]], main, session.id, task, session.incomplete);
          }
        }
      }
      if (!comparable) continue;
      const key = JSON.stringify([session.agent ?? 'omp', session.project, kind, model]);
      let cohort = cohorts.get(key);
      if (!cohort) {
        cohort = new Map();
        cohorts.set(key, cohort);
      }
      const set = signature(members);
      let group = cohort.get(set);
      if (!group) {
        group = { members, combination, agent: session.agent, project: session.project, kind, model, size: 0, counts: new Map() };
        cohort.set(set, group);
      }
      record(group, task, session.id);
    }
  }
  for (const cohort of cohorts.values()) compareCohort(cohort);
  for (const row of main.values()) finishImpact(row);
  const unused = snapshot.inventory.filter(skill =>
    (!project || !skill.project || project === skill.project) && !observed.has(skill.source === '?' ? identity(skill) : skill.source));
  return {
    agents: snapshot.agents, diagnostics: snapshot.diagnostics,
    main: rank(main), mainSessions, coverage, pairs: frequent(pairs), combinations: frequent(combinations),
    subagents: rank(subagents), projects: [...projects].sort(),
    activity: activity(selected, from, now), incompleteSessions, unused, warnings: snapshot.warnings, durationMs, cost
  };
}
