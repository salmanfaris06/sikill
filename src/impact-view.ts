import type { Comparison, Counts, Exploratory, Indicator, OutcomeSummary, Row, SkillImpact, TaskMetrics } from './model';
import { amount, cell, clip, indicators, kinds, line, meter, points, skillCells, skillList, source, wrap, type Line, type SkillHint, type Tone } from './view';

const actions = {
  insufficient: 'Gather evidence', retain: 'Keep for now',
  review: 'Review', improve: 'Prioritize fixes',
};
const actionIcons = { insufficient: '○', retain: '✓', review: '!', improve: '↑' };
const actionTones = {
  insufficient: 'muted', retain: 'read', review: 'warning', improve: 'warning',
} satisfies Record<SkillImpact['recommendation'], Tone>;
const shortActions = {
  insufficient: 'Gather', retain: 'Keep', review: 'Review', improve: 'Fix',
};
const reasons = {
  insufficient: 'No exact comparison has at least 10 measured tasks in each group for the same indicator.',
  retain: 'At least one exact comparison has 10 or more measured tasks in each group. None triggered a review.',
};

function percent(part: number, total: number): string {
  if (!total) return '—';
  const value = Math.round(100 * part / total);
  if (value === 0 && part) return '<1%';
  if (value === 100 && part < total) return '>99%';
  return `${value}%`;
}

export function impactLine(width: number, row?: Row, hint?: SkillHint): Line {
  const data = row?.impact;
  const full = width >= 56;
  const originWidth = width >= 86 ? Math.min(32, Math.floor(width / 4)) : 0;
  const count = data ? `${data.observed}/${data.tasks}` : row ? '—' : full ? 'Observed/tasks' : 'Observed';
  const rate = data ? percent(data.observed, data.tasks) : row ? '—' : '%';
  const label = data ? `${actionIcons[data.recommendation]} ${(full ? actions : shortActions)[data.recommendation]}`
    : row ? '—' : full ? 'Recommendation' : 'Action';
  const action = cell(label, full ? 18 : 9);
  const barWidth = width >= 68 ? 10 : 0;
  const countWidth = Math.min(width - action.length - originWidth - barWidth - 12, Math.max(full ? 14 : 9, count.length));
  const size = width - originWidth - action.length - countWidth - 7 - barWidth;
  const name = skillCells(row, hint, size, originWidth ? originWidth - 1 : 0);
  const bar = !barWidth ? [] : row ? meter(data?.observed ?? 0, data?.tasks ?? 0, barWidth, 'highlight')
    : [{ text: cell('Coverage', barWidth) }];
  return line([
    { text: name + ' ' }, ...bar,
    { text: `${clip(count, countWidth).padStart(countWidth)} ${rate.padStart(4)} ` },
    { text: action, tone: data ? actionTones[data.recommendation] : undefined },
  ]);
}

function result({ bad, known }: Counts): string {
  return known ? `${bad}/${known} (${percent(bad, known)})` : 'not measured';
}

type AddLine = (text: string, tone?: Line['tone']) => void;

function writer(lines: Line[], width: number): AddLine {
  return (text, tone) => {
    for (const part of wrap(text, width)) lines.push({ text: part, tone });
  };
}

function outcomes(summary: OutcomeSummary, add: AddLine) {
  const { tasks, observed, incomplete } = summary;
  const unknown = tasks - observed;
  add(`◎ Observed outcomes: ${observed}/${tasks} ${tasks === 1 ? 'task' : 'tasks'} (${percent(observed, tasks)})`, 'accent');
  add(`Unknown outcomes: ${unknown} ${unknown === 1 ? 'task' : 'tasks'}, including ${incomplete} from incomplete sessions.`);
  if (!observed) return;
  add('');
  add('▥ Adverse outcomes by indicator (adverse/measured)', 'accent');
  if (summary.outcomes.testCommand) add('Test command status and test results count separately.', 'muted');
  for (const key of Object.keys(indicators) as Indicator[]) {
    const count = summary.outcomes[key];
    if (!count?.known) continue;
    add(`${indicators[key]}: ${result(count)} · ${tasks - count.known} unknown`);
  }
}

export function combinationEvidence(summary: OutcomeSummary, width: number): Line[] {
  const lines: Line[] = [];
  const add = writer(lines, width);
  outcomes(summary, add);
  add('These outcomes describe tasks that used this combination. They do not establish the cause.', 'muted');
  return lines;
}

function metrics(data: SkillImpact, add: AddLine) {
  add('');
  add('∑ Averages per task · n = measured tasks', 'accent');
  add('Metrics cover the whole task, not just this skill. They exclude incomplete sessions.', 'muted');
  function metric(key: keyof TaskMetrics, label: string, showTotal = false) {
    const { total, known } = data.metrics[key];
    if (!known) return add(`${label}: not measured (n=0)`, 'muted');
    const mean = total / known;
    const value = key === 'cost' ? `USD ${amount.format(mean)}` : key === 'durationMs'
      ? `${amount.format(mean / 1000)} seconds` : mean.toLocaleString('en-US', { maximumFractionDigits: 2 });
    add(`${label}: ${value} (n=${known})${showTotal ? ` · total ${total}` : ''}`);
  }
  metric('tokens', 'Tokens');
  metric('cost', 'Estimated cost');
  metric('durationMs', 'Duration');
  metric('toolCalls', 'Tool calls');
  add('');
  add('✓ Checks after the final combination loaded', 'accent');
  metric('checks', 'Completed', true);
  metric('retries', 'Retried after failure', true);
  metric('recoveries', 'Passed after failure', true);
}

const matches = { exact: 'Exact', similar: 'Similar', unmatched: 'No match' };

function comparison(c: Comparison | Exploratory, add: AddLine) {
  const match = 'match' in c ? matches[c.match] : 'Exploratory';
  const review = 'review' in c && c.review;
  add(`${review ? '! Needs review · ' : ''}${match} · ${indicators[c.indicator]} · ${c.project} · ${kinds[c.kind] ?? c.kind} · ${c.model} · ${c.agent ?? 'omp'}`,
    review ? 'warning' : 'accent');
  if ('match' in c) {
    add(`Companion skills: ${skillList(c.companions)}`);
    if (c.match === 'similar') add(`Comparison skills: ${skillList(c.controlSkills)}`);
  }
  for (const key of ['withSkill', 'baseline'] as const) {
    if (key === 'baseline' && 'match' in c && c.match === 'unmatched') return;
    const group = c[key];
    const unknown = 'unknown' in group ? ` · ${group.unknown} unknown` : '';
    add(`${key === 'withSkill' ? 'With' : 'Without'} skill: ${result(group)}${unknown}`);
  }
  if (c.delta === null) add('Difference unknown. At least one group has no measurements.', 'muted');
  else {
    add(`Difference in adverse outcome rates: ${points.format(c.delta)} percentage points`);
    if (c.withSkill.known < 10 || c.baseline.known < 10) add('Small sample: at least one group has fewer than 10 measured tasks.', 'warning');
  }
}

function trigger(c: Comparison, add: AddLine) {
  add(`Exact · ${indicators[c.indicator]} · adverse/measured`, 'warning');
  add(`With skill: ${result(c.withSkill)} · Without skill: ${result(c.baseline)}`);
  add(`${points.format(c.delta!)} percentage points · Project: ${c.project}`, 'highlight');
}

function reviewEvidence(comparisons: Comparison[], action: 'review' | 'improve', add: AddLine) {
  add(`${actionIcons[action]} ${actions[action]}`, actionTones[action]);
  if (action === 'review') return trigger(comparisons.find(c => c.review)!, add);

  const first = new Map<Indicator, Comparison>();
  for (const c of comparisons) {
    if (!c.review) continue;
    const prior = first.get(c.indicator);
    if (!prior) first.set(c.indicator, c);
    else if (prior.project !== c.project) {
      trigger(prior, add);
      trigger(c, add);
      return;
    }
  }
}

export function impactDetails(row: Row, width: number): Line[] {
  const lines: Line[] = [];
  const add = writer(lines, width);
  const data = row.impact;
  if (data?.recommendation === 'review' || data?.recommendation === 'improve') {
    reviewEvidence(row.comparisons, data.recommendation, add);
  }
  if (Bun.stringWidth(row.name) + '◇ Details · '.length > width) add(row.name, 'accent');
  add(`▱ Source: ${source(row)} · Main sessions: ${row.sessions} · Loads: ${row.loads}`, 'highlight');
  if (!data) {
    add('Impact data unavailable.', 'muted');
    return lines;
  }
  const { recommendation } = data;
  if (recommendation === 'retain' || recommendation === 'insufficient') {
    add(`${actionIcons[recommendation]} ${actions[recommendation]}`, actionTones[recommendation]);
    add(reasons[recommendation]);
  }
  add('');
  outcomes(data, add);
  add(`Tasks eligible for grouping by agent, project, model and task type: ${data.eligible}`);
  metrics(data, add);
  add('');
  add('⇄ Adverse outcome comparisons', 'accent');
  add('The agent, project, model and task type match. Difference = rate with skill minus rate without skill. This does not prove causation.', 'muted');
  add('≡ Exact and similar matches', 'highlight');
  add('Exact: companion skills match. Review if each group has ≥10 measured tasks and the difference is ≥20 percentage points.', 'muted');
  add('Similar: routine skills also differ. These comparisons do not affect the recommendation.', 'muted');
  if (!row.comparisons.length) add('No comparable task groups yet.');
  for (const c of row.comparisons) comparison(c, add);
  add('');
  add('◇ Exploratory · companion skills may differ', 'highlight');
  add('Other skills may affect the outcome. These comparisons do not affect the recommendation.', 'muted');
  if (!data.exploratory.length) add('No indicator has measurements in both groups.');
  for (const c of data.exploratory) comparison(c, add);
  return lines;
}
