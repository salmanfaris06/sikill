import type { Comparison, Counts, Indicator, Installation, OutcomeSummary, Row, SkillImpact, Task, TaskMetrics } from './model';

export function emptySummary(): OutcomeSummary {
  return { tasks: 0, incomplete: 0, observed: 0, outcomes: {} };
}

function emptyImpact(): SkillImpact {
  const sample = () => ({ total: 0, known: 0 });
  return {
    ...emptySummary(), eligible: 0, recommendation: 'insufficient',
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
  members: Installation[];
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
  const bySkill = new Map<Installation, Map<Indicator, Counts>>();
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
      row.exploratory.push({ agent, project, model, kind, indicator, withSkill, baseline, delta });
    }
  }
}

export const minimumMeasured = 10;

export function sampleGap(withSkill: Counts, baseline: Counts) {
  return Math.max(0, minimumMeasured - withSkill.known) + Math.max(0, minimumMeasured - baseline.known);
}

// More measurements cannot turn a different set of companions into an exact match.
export function exactSampleGap(match: Comparison['match'], withSkill: Counts, baseline: Counts) {
  return match === 'exact' ? sampleGap(withSkill, baseline) : Infinity;
}

export function closestComparison(sources: Installation[]) {
  let closest: { comparison: Comparison; installation: Installation } | undefined;
  let missing = Infinity;
  for (const installation of sources) {
    for (const c of installation.comparisons) {
      const gap = exactSampleGap(c.match, c.withSkill, c.baseline);
      if (gap < missing) {
        closest = { comparison: c, installation };
        missing = gap;
      }
    }
  }
  return closest;
}

export function recommendation(source: Installation): { action: SkillImpact['recommendation']; evidence: Comparison[] } {
  let measured = false;
  let first: Map<Indicator, Comparison> | undefined;
  for (const c of source.comparisons) {
    if (exactSampleGap(c.match, c.withSkill, c.baseline) !== 0) continue;
    measured = true;
    if (!c.review) continue;
    first ??= new Map();
    const prior = first.get(c.indicator);
    if (!prior) first.set(c.indicator, c);
    else if (prior.project !== c.project) return { action: 'improve', evidence: [prior, c] };
  }
  if (first) return { action: 'review', evidence: [first.values().next().value!] };
  return { action: measured ? 'retain' : 'insufficient', evidence: [] };
}

const priority = { insufficient: 0, retain: 1, review: 2, improve: 3 };

export function finishImpact(row: Row) {
  // Only one installation can supply the evidence for a recommendation.
  const impact = row.impact ??= emptyImpact();
  for (const source of row.sources) {
    source.recommendation = recommendation(source).action;
    source.comparisons.sort((a, b) => Number(b.review) - Number(a.review)
      || Number(a.delta === null) - Number(b.delta === null) || a.match.localeCompare(b.match));
    source.exploratory.sort((a, b) => Math.min(b.withSkill.known, b.baseline.known) - Math.min(a.withSkill.known, a.baseline.known));
  }
  row.sources.sort((a, b) => priority[b.recommendation!] - priority[a.recommendation!] || b.sessions - a.sessions);
  impact.recommendation = row.sources[0].recommendation!;
  row.review = impact.recommendation === 'review' || impact.recommendation === 'improve';
}
