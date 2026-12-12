import type { Counts, Indicator, OutcomeSummary, Row, SkillImpact, Task, TaskMetrics } from './model';

export function emptySummary(): OutcomeSummary {
  return { tasks: 0, incomplete: 0, observed: 0, outcomes: {} };
}

function emptyImpact(): SkillImpact {
  const sample = () => ({ total: 0, known: 0 });
  return {
    ...emptySummary(), eligible: 0, exploratory: [], recommendation: 'insufficient',
    metrics: {
      tokens: sample(), cost: sample(), durationMs: sample(), toolCalls: sample(),
      checks: sample(), retries: sample(), recoveries: sample(),
    },
  };
}

export function recordOutcomes(summary: OutcomeSummary, task: Task, incomplete: boolean) {
  summary.tasks++;
  if (incomplete) {
    summary.incomplete++;
    return false;
  }
  let observed = false;
  for (const key in task.outcomes) {
    const indicator = key as Indicator;
    const bad = task.outcomes[indicator];
    if (bad === undefined) continue;
    observed = true;
    const count = summary.outcomes[indicator] ??= { known: 0, bad: 0 };
    count.known++;
    if (bad) count.bad++;
  }
  if (observed) summary.observed++;
  return observed;
}

export function recordImpact(row: Row, task: Task, incomplete: boolean, comparable: boolean) {
  const impact = row.impact ??= emptyImpact();
  const observed = recordOutcomes(impact, task, incomplete);
  if (observed && comparable) impact.eligible++;
  else row.unassessed++;
  if (incomplete || !task.metrics) return;
  for (const key in task.metrics) {
    const metric = key as keyof TaskMetrics;
    const value = task.metrics[metric];
    if (value === null) continue;
    const sample = impact.metrics[metric];
    sample.known++;
    sample.total += value;
  }
}

// Each group contains disjoint tasks for one exact skill set in the same cohort.
// Subtract all sets containing the skill, including those with different companions.
type CohortGroup = {
  agent?: string;
  members: Row[];
  project: string;
  kind: string;
  model: string;
  counts: Map<Indicator, Counts>;
};

function merge(counts: Map<Indicator, Counts>, indicator: Indicator, source: Counts) {
  const current = counts.get(indicator);
  if (current) {
    current.known += source.known;
    current.bad += source.bad;
  } else counts.set(indicator, { known: source.known, bad: source.bad });
}

export function explore(groups: Map<string, CohortGroup>) {
  if (groups.size < 2) return;
  const total = new Map<Indicator, Counts>();
  const bySkill = new Map<Row, Map<Indicator, Counts>>();
  for (const group of groups.values()) {
    for (const [indicator, count] of group.counts) merge(total, indicator, count);
    for (const row of group.members) {
      let counts = bySkill.get(row);
      if (!counts) {
        counts = new Map();
        bySkill.set(row, counts);
      }
      for (const [indicator, count] of group.counts) merge(counts, indicator, count);
    }
  }
  const { agent, project, model, kind } = groups.values().next().value!;
  for (const [row, counts] of bySkill) {
    for (const [indicator, withSkill] of counts) {
      const all = total.get(indicator)!;
      const baseline = { known: all.known - withSkill.known, bad: all.bad - withSkill.bad };
      if (!baseline.known) continue;
      const delta = 100 * (withSkill.bad * baseline.known - baseline.bad * withSkill.known) / (withSkill.known * baseline.known);
      row.impact!.exploratory.push({ agent, project, model, kind, indicator, withSkill, baseline, delta });
    }
  }
}

export function finishImpact(row: Row) {
  // A session may contain a load outside any identifiable user task.
  const impact = row.impact ??= emptyImpact();
  impact.exploratory.sort((a, b) => Math.min(b.withSkill.known, b.baseline.known) - Math.min(a.withSkill.known, a.baseline.known));
  const firstProject = new Map<Indicator, string>();
  for (const c of row.comparisons) {
    if (c.match !== 'exact' || c.withSkill.known < 10 || c.baseline.known < 10) continue;
    if (!c.review) {
      if (impact.recommendation === 'insufficient') impact.recommendation = 'retain';
      continue;
    }
    const first = firstProject.get(c.indicator);
    if (first && first !== c.project) {
      impact.recommendation = 'improve';
      return;
    }
    firstProject.set(c.indicator, c.project);
    impact.recommendation = 'review';
  }
}
