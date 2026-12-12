import { order, tabs, type Tab } from './dashboard';
import type { Report } from './model';
import { clip, fitIdentifier, line, type Line, type Segment } from './view';

const icons: Record<Tab, string> = {
  o: '◫', i: '◎', '1': '≡', '2': '┬', '3': '○', '4': '!', '5': '⇄', '6': '≠',
  '7': '⊞', '8': '▥', '9': '▱', s: '☷', a: '▦',
};

export function masthead(scope: string, width: number): Line {
  const brand = '◈ Sikill';
  const filter = fitIdentifier(`◷ ${scope}`, width - brand.length - 2);
  return line([
    { text: brand.padEnd(width - Bun.stringWidth(filter)), tone: 'accent' },
    { text: filter, tone: 'highlight' },
  ]);
}

export function nav(tab: Tab, width: number): Line {
  const index = order.indexOf(tab);
  let start = index, end = index + 1;
  // Reserve a cell on either side for tabs outside the viewport.
  let size = tabs[tab].length + 6 + 2;
  for (let distance = 1; distance < order.length; distance++) {
    for (const i of [index - distance, index + distance]) {
      if (i < 0 || i >= order.length || (i !== start - 1 && i !== end)) continue;
      const extra = tabs[order[i]].length + 4;
      if (size + extra > width) continue;
      size += extra;
      if (i < start) start--; else end++;
    }
  }
  const spans: Segment[] = [];
  if (start) spans.push({ text: '‹', tone: 'muted' });
  for (let i = start; i < end; i++) {
    const key = order[i];
    if (key === tab) spans.push({ text: ` ${icons[key]} ${key} ${tabs[key]} `, tone: 'active' });
    else spans.push({ text: ` ${key} `, tone: 'highlight' }, { text: `${tabs[key]} `, tone: 'muted' });
  }
  if (end < order.length) spans.push({ text: '›', tone: 'muted' });
  return line(spans);
}

export function section(tab: Tab, query: string, index: string, width: number): Line {
  const title = query ? `⌕ Search: ${query}` : tab === 'o' ? '≡ Ranking · unique sessions'
    : tab === 'i' ? '◎ Impact · evidence per task' : `${icons[tab]} ${tabs[tab]}`;
  const text = clip(title, width - index.length - 2);
  const gap = width - Bun.stringWidth(text) - index.length - 2;
  return line([
    { text, tone: 'accent' },
    { text: ` ${'─'.repeat(gap)} `, tone: 'rule' },
    { text: index, tone: 'highlight' },
  ]);
}

export function overviewSummary(report: Report, width: number): Line {
  const { mainSessions: sessions, main, activity: { total } } = report;
  const skills = main.length;
  const metrics: Segment[] = [
    { text: `${sessions} session${sessions === 1 ? '' : 's'}`, tone: 'highlight' },
    { text: ' · ', tone: 'muted' },
    { text: `${skills} skill${skills === 1 ? '' : 's'}`, tone: 'accent' },
    { text: ' · ', tone: 'muted' },
    { text: `${total} load${total === 1 ? '' : 's'}`, tone: 'read' },
  ];
  const room = width - metrics.reduce((n, s) => n + s.text.length, 0);
  const heading = room >= 30 ? '▥ Daily loads · main sessions' : '▥ Daily loads';
  if (room >= heading.length + 1) metrics.unshift({ text: heading.padEnd(room), tone: 'normal' });
  else if (room < 0) return line([
    { text: `Sess ${sessions}  `, tone: 'highlight' }, { text: `Skills ${skills}  `, tone: 'accent' },
    { text: `Loads ${total}`, tone: 'read' },
  ]);
  return line(metrics);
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
