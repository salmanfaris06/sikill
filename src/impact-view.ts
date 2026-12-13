import type { Comparison, Counts, Exploratory, Indicator, Installation, OutcomeSummary, Row, SkillImpact, TaskMetrics } from './model';
import { amount, cell, clip, detailWriter, indicators, kinds, line, meter, points, skillList, source, type DetailWriter, type Line, type Tone } from './view';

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

function percent(part: number, total: number): string {
  if (!total) return '—';
  const value = Math.round(100 * part / total);
  if (value === 0 && part) return '<1%';
  if (value === 100 && part < total) return '>99%';
  return `${value}%`;
}

export function impactLine(width: number, row?: Row): Line {
  const data = row?.impact;
  const full = width >= 56;
  const count = data ? `${data.observed}/${data.tasks}` : row ? '—' : full ? 'Observed/tasks' : 'Observed';
  const rate = data ? percent(data.observed, data.tasks) : row ? '—' : '%';
  const label = data ? `${actionIcons[data.recommendation]} ${(full ? actions : shortActions)[data.recommendation]}`
    : row ? '—' : full ? 'Recommendation' : 'Action';
  const action = cell(label, full ? 18 : 9);
  const barWidth = width >= 68 ? 10 : 0;
  const countWidth = Math.min(width - action.length - barWidth - 12, Math.max(full ? 14 : 9, count.length));
  const size = width - action.length - countWidth - 7 - barWidth;
  const name = cell(row?.name ?? 'Skill', size);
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

type AddLine = DetailWriter['add'];

function outcomes(summary: OutcomeSummary, { add, section, stat }: DetailWriter) {
  const { tasks, observed, incomplete } = summary;
  const unknown = tasks - observed;
  stat('Observed outcomes', `${observed}/${tasks} ${tasks === 1 ? 'task' : 'tasks'} (${percent(observed, tasks)})`, 'highlight');
  stat('Unknown outcomes', `${unknown} ${unknown === 1 ? 'task' : 'tasks'}`);
  if (incomplete) stat('From incomplete sessions', String(incomplete));
  if (!observed) return;
  section('Adverse outcomes', 'Adverse/measured');
  if (summary.outcomes.testCommand) add('Test command status and test results count separately.', 'muted');
  for (const key of Object.keys(indicators) as Indicator[]) {
    const count = summary.outcomes[key];
    if (!count?.known) continue;
    stat(indicators[key], `${result(count)} · ${tasks - count.known} unknown`);
  }
}

export function combinationEvidence(summary: OutcomeSummary, width: number): Line[] {
  const doc = detailWriter(width);
  outcomes(summary, doc);
  doc.add('These outcomes do not establish the cause.', 'muted');
  return doc.lines;
}

function metrics(data: SkillImpact, { add, section, stat }: DetailWriter) {
  section('Averages per task', 'n = measured tasks');
  add('Metrics cover the whole task, not just this skill. They exclude incomplete sessions.', 'muted');
  function metric(key: keyof TaskMetrics, label: string, showTotal = false) {
    const { total, known } = data.metrics[key];
    if (!known) return stat(label, 'not measured (n=0)', 'muted');
    const mean = total / known;
    const value = key === 'cost' ? `USD ${amount.format(mean)}` : key === 'durationMs'
      ? `${amount.format(mean / 1000)} seconds` : mean.toLocaleString('en-US', { maximumFractionDigits: 2 });
    stat(label, `${value} (n=${known})${showTotal ? ` · total ${total}` : ''}`);
  }
  metric('tokens', 'Tokens');
  metric('cost', 'Estimated cost');
  metric('durationMs', 'Duration');
  metric('toolCalls', 'Tool calls');
  section('Checks after the final combination loaded');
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

function reviewEvidence(item: Installation, action: 'review' | 'improve', width: number, doc: DetailWriter) {
  const { add, stat } = doc;
  function trigger(c: Comparison) {
    const difference = `${points.format(c.delta!)} percentage points`;
    if (width < 56) {
      add(`Exact · ${indicators[c.indicator]} · adverse`, 'warning');
      stat('With skill', result(c.withSkill));
      stat('Without skill', result(c.baseline));
      add(difference, 'highlight');
      add(`Project: ${c.project}`, 'muted');
    } else {
      add(`Exact · ${indicators[c.indicator]} · adverse/measured`, 'warning');
      add(`With skill: ${result(c.withSkill)} · Without skill: ${result(c.baseline)}`);
      add(`${difference} · Project: ${c.project}`, 'highlight');
    }
  }
  const { comparisons } = item;
  add(`${actionIcons[action]} ${actions[action]}`, actionTones[action]);
  add(`Source: ${source(item)}`, 'highlight');
  if (action === 'review') return trigger(comparisons.find(c => c.review)!);

  const first = new Map<Indicator, Comparison>();
  for (const c of comparisons) {
    if (!c.review) continue;
    const prior = first.get(c.indicator);
    if (!prior) first.set(c.indicator, c);
    else if (prior.project !== c.project) {
      trigger(prior);
      trigger(c);
      return;
    }
  }
}

function evidenceGap(data: SkillImpact, sources: Installation[], width: number, add: AddLine) {
  add(`${actionIcons.insufficient} ${actions.insufficient}`, actionTones.insufficient);
  if (!data.tasks) return add('No qualifying tasks with this skill in this selection.');
  if (!data.observed) {
    const n = data.incomplete;
    return add('No measured outcomes.' + (n ? ` ${n} ${n === 1 ? 'task' : 'tasks'} came from incomplete sessions.` : ''));
  }
  if (!data.eligible) return add('No measured tasks have all grouping details.');

  let closest: { comparison: Comparison; installation: Installation } | undefined;
  let missing = Infinity;
  for (const item of sources) {
    for (const c of item.comparisons) {
      if (c.match !== 'exact') continue;
      const gap = Math.max(0, 10 - c.withSkill.known) + Math.max(0, 10 - c.baseline.known);
      if (gap < missing) {
        closest = { comparison: c, installation: item };
        missing = gap;
      }
    }
  }
  if (!closest) return add('No exact comparison recorded. Companion skills must match.');

  const { indicator, project, kind, model, agent, withSkill, baseline, companions } = closest.comparison;
  const title = `Exact · ${indicators[indicator]}`;
  const group = `${kinds[kind] ?? kind} · ${model} · ${agent ?? 'omp'}`;
  const subject = `${title} · ${project}`;
  const heading = `${subject} · ${group}`;
  const measured = `Measured: ${withSkill.known} with, ${baseline.known} without.`;
  const fits = Bun.stringWidth(heading) <= width;
  const showProject = Bun.stringWidth(subject) <= width;
  add(fits ? heading : showProject ? subject : title, 'accent');
  add(`${measured} Need 10 each.`);
  add(`Source: ${source(closest.installation)}`, 'highlight');
  if (!fits) add(showProject ? group : `${project} · ${group}`);
  add(`Companion skills: ${skillList(companions)}`);
}

export function impactDetails(row: Row, width: number): Line[] {
  const doc = detailWriter(width);
  const { lines, add, section, stat, summary } = doc;
  const data = row.impact;
  if (!data) {
    add('Impact data unavailable.', 'muted');
    return lines;
  }
  const lead = row.sources[0];
  if (data.recommendation === 'review' || data.recommendation === 'improve') {
    reviewEvidence(lead, data.recommendation, width, doc);
  } else if (data.recommendation === 'insufficient') {
    evidenceGap(data, row.sources, width, add);
  } else {
    add(`${actionIcons.retain} ${actions.retain}`, actionTones.retain);
    add(`Source: ${source(lead)}`, 'highlight');
    add('At least one exact comparison has 10 or more measured tasks in each group. None triggered a review.');
  }
  if (Bun.stringWidth(row.name) + '◇ Details · '.length > width) add(row.name, 'accent');
  section('Sources', 'Observed/tasks · Action');
  for (const item of row.sources) {
    const action = item.recommendation!;
    const count = `${item.evidence?.observed ?? 0}/${item.evidence?.tasks ?? 0}`;
    stat(source(item), `${count} · ${width < 56 ? shortActions[action] : actions[action]}`, actionTones[action]);
  }
  if (row.sources.length > 1) add('Tasks can overlap. Each recommendation uses one source.', 'muted');
  section('All sources');
  summary(`Main sessions: ${row.sessions}`, `Loads: ${row.loads}`);
  outcomes(data, doc);
  stat('Eligible for comparison', String(data.eligible));
  metrics(data, doc);
  section('Exact and similar matches');
  add('Agent, project, model and task type match. Difference = rate with skill minus rate without skill. This does not prove causation.', 'muted');
  add('Exact: companion installations match. Review requires ≥10 measured tasks per group and a difference of ≥20 percentage points.', 'muted');
  add('Similar: routine installations may differ. These comparisons do not affect the recommendation.', 'muted');
  if (!row.sources.some(s => s.comparisons.length)) add('No comparable task groups yet.');
  for (const item of row.sources) {
    if (!item.comparisons.length) continue;
    add(`Source: ${source(item)}`, 'highlight');
    for (const c of item.comparisons) comparison(c, add);
  }
  section('Exploratory', 'Companions may differ');
  add('Other skills may affect the outcome. These comparisons do not affect the recommendation.', 'muted');
  if (!row.sources.some(s => s.exploratory.length)) add('No indicator has measurements in both groups.');
  for (const item of row.sources) {
    if (!item.exploratory.length) continue;
    add(`Source: ${source(item)}`, 'highlight');
    for (const c of item.exploratory) comparison(c, add);
  }
  return lines;
}
