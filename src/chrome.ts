import { overviewLimit, tabs, type OverviewStats, type Tab, type View } from './dashboard';
import type { Report } from './model';
import { clip, fitIdentifier, line, type Line, type Segment } from './view';

export function masthead(scope: string, width: number): Line {
  const brand = width >= 36 ? '▂▄▆ Sikill' : 'Sikill';
  const filter = fitIdentifier(`◷ ${scope}`, width - brand.length - 2);
  return line([
    { text: brand, tone: 'accent' },
    { text: ' '.repeat(width - brand.length - Bun.stringWidth(filter)) },
    { text: filter, tone: 'normal' },
  ]);
}

export function section(tab: Tab, view: View, filtered: boolean, query: string, room: number): Line {
  const spans: Segment[] = [];
  const filter = view === 'Impact' ? 'Needs review' : view === 'Pairs' ? 'Exclude routine' : '';
  const toggle = filter ? `f ${filter}: ${filtered ? 'on' : 'off'}` : '';
  if (query) {
    const scope = filtered ? view === 'Impact' ? 'Needs review' : 'Non-routine' : view;
    spans.push({ text: clip(`${scope} · ⌕ ${query}`, room), tone: 'accent' });
  } else if (view === 'Overview') {
    spans.push({ text: clip(`Top ${overviewLimit} · unique sessions`, room), tone: 'accent' });
    if (room >= 90) spans.push({ text: '   2 All skills', tone: 'muted' });
  } else if (view !== 'Impact') {
    const views = tabs[tab].views;
    const full = views.join('  ').length + 2 + (toggle ? toggle.length + 3 : 0) <= room;
    for (const name of full ? views : [view]) {
      if (spans.length) spans.push({ text: '  ' });
      spans.push(name === view ? { text: `[${name}]`, tone: 'accent' } : { text: name, tone: 'muted' });
    }
  }
  if (toggle && !query) {
    const text = view === 'Pairs' && toggle.length + 10 > room ? `f Routine: ${filtered ? 'out' : 'in'}` : toggle;
    spans.push({ text: (spans.length ? ' · ' : '') + text, tone: filtered ? 'warning' : 'highlight' });
  }
  return line(spans);
}

export function overviewStatus(stats: OverviewStats, width: number): Line {
  const review = `Needs review: ${stats.review}`;
  const unused = `Unobserved: ${stats.unobserved.length}`;
  const compact = review.length + unused.length + 3 > width;
  return line([
    { text: compact ? `Review ${stats.review}` : review, tone: stats.review ? 'warning' : 'muted' },
    { text: ' · ', tone: 'rule' },
    { text: compact ? `Unseen ${stats.unobserved.length}` : unused, tone: 'normal' },
  ]);
}

export function overviewSummary(report: Report, width: number, wide: boolean): Line {
  const { mainSessions, main, activity } = report;
  const metrics = [
    { value: mainSessions, label: 'session', tone: 'highlight' },
    { value: main.length, label: 'skill', tone: 'accent' },
    { value: activity.total, label: 'load', tone: 'read' },
  ] as const;
  const cells = wide ? [...metrics, { value: activity.activeDays, label: 'active day', tone: 'command' } as const] : metrics;
  const spans: Segment[] = [];
  let used = 0;
  for (const [index, { value, label, tone }] of cells.entries()) {
    const text = `${value} ${label}${value === 1 ? '' : 's'}`;
    if (wide) {
      const pad = Math.max(0, Math.floor(index * width / cells.length) - used);
      spans.push({ text: ' '.repeat(pad) + '▌ ', tone });
      used += pad + 2;
    } else if (index) {
      spans.push({ text: ' · ', tone: 'rule' });
      used += 3;
    }
    spans.push({ text, tone: wide ? 'normal' : tone });
    used += text.length;
  }
  if (used <= width) return line(spans);
  return line([
    { text: `Sess ${mainSessions}  `, tone: 'highlight' }, { text: `Skills ${main.length}  `, tone: 'accent' },
    { text: `Loads ${activity.total}`, tone: 'read' },
  ]);
}

export function shortcuts(...items: string[]): Line {
  const spans: Segment[] = [];
  for (const item of items) {
    const split = item.indexOf(' ');
    const key = split < 0 ? item : item.slice(0, split);
    spans.push({ text: (spans.length ? '  ' : '') + key, tone: 'accent' });
    if (split >= 0) spans.push({ text: item.slice(split), tone: 'muted' });
  }
  return line(spans);
}
