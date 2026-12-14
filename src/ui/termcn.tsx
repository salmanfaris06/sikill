// Adapted from https://termcn.dev/r/opentui/{tabs,badge,divider,table,select}.json (MIT, see LICENSE-TERMCN).
// Sikill owns focus and key routing, including Tab in search and Shift+Tab in nested views.
import { memo } from 'react';
import { order, rowText, tabs, type DisplayNames, type Item, type Tab, type View } from '../dashboard';
import type { ActivityDay, Row } from '../model';
import { fitIdentifier } from '../view';
import { colors, surfaces } from './theme';

export const Tabs = memo(function Tabs({ activeTab, width }: { activeTab: Tab; width: number }) {
  const index = order.indexOf(activeTab);
  let start = index, end = index;
  let size = tabs[activeTab].name.length + 8;
  for (let distance = 1; distance < order.length; distance++) {
    for (const i of [index - distance, index + distance]) {
      if (i < 0 || i >= order.length || (i !== start - 1 && i !== end + 1)) continue;
      const extra = tabs[order[i]].name.length + 4;
      if (size + extra > width) continue;
      size += extra;
      if (i < start) start--; else end++;
    }
  }
  const full = start === 0 && end === order.length - 1;
  const icons = full && width >= size + (order.length - 2) * 2;
  return <box flexDirection="row" height={1} backgroundColor={surfaces.heading}>
    {start > 0 && <text fg={colors.muted}>‹</text>}
    {order.slice(start, end + 1).map(key => {
      const { icon, name } = tabs[key];
      const active = key === activeTab;
      return <box key={key} flexGrow={1} alignItems="center" backgroundColor={active ? colors.accent : surfaces.heading}>
        <text fg={active ? colors.active : colors.normal} wrapMode="none">
          <span fg={active ? colors.active : colors.muted}>{` ${icons || active ? icon + ' ' : ''}${key} `}</span>
          {active ? <b>{name}</b> : name}{' '}
        </text>
      </box>;
    })}
    {end < order.length - 1 && <text fg={colors.muted}>›</text>}
  </box>;
});

export function Badge({ children }: { children: string }) {
  return <text height={1} fg={colors.accent} wrapMode="none"><b>{children}</b></text>;
}

export function Divider() {
  return <box height={1} flexGrow={1} border={['top']} borderStyle="single" borderColor={colors.rule} />;
}

// Match the full trend: scale each skill separately and keep zero days on the calendar.
function weekTrend(row: Row, days: ActivityDay[], spaced: boolean) {
  const first = days.length - 7;
  let peak = 1;
  for (let i = first; i < days.length; i++) peak = Math.max(peak, row.daily[days[i].date] ?? 0);
  let text = '';
  for (let i = first; i < days.length; i++) {
    const count = row.daily[days[i].date] ?? 0;
    if (spaced && i > first) text += ' ';
    text += '·▁▂▃▄▅▆▇█'[Math.ceil(count * 8 / peak)];
  }
  return text;
}

const TableRow = memo(function TableRow({ item, index, active, view, names, width, columns, installs, showTrend, days }: {
  item: Item; index: number; active: boolean; view: View; names: DisplayNames; width: number;
  columns: number; installs: string; showTrend: boolean; days: ActivityDay[];
}) {
  const color = active ? colors.selected : 'review' in item && item.review ? colors.warning : colors.normal;
  const row = rowText(columns, view, names, item, index + 1, width - 2);
  const text = view === 'Overview' || (active && (view === 'Main' || view === 'Subagents')) ? row.text : row.spans?.map((span, i) =>
    <span key={i} fg={span.tone ? colors[span.tone] : color}>{span.text}</span>) ?? row.text;
  return <box height={1} flexDirection="row" backgroundColor={active ? surfaces.selection : surfaces.background}>
    <text fg={active ? colors.active : colors.accent} bg={active ? colors.accent : surfaces.background}>{active ? '›' : ' '}</text>
    <text width={columns + 1} fg={color} wrapMode="none">{' '}{active ? <b>{text}</b> : text}</text>
    {installs && 'sources' in item && <text fg={colors.highlight}>{String(item.sources.length).padStart(installs.length)}</text>}
    {showTrend && 'daily' in item && <text fg={active ? colors.accent : colors.highlight}>{`  ${weekTrend(item, days, width >= 105)}`}</text>}
  </box>;
});

// Render only the visible page. The report's column formatters measure terminal cells, not UTF-16 units.
export const Table = memo(function Table({ data, view, names, width, start, page, activeRow, days }: {
  data: Item[]; view: View; names: DisplayNames; width: number; start: number; page: number; activeRow: number;
  days: ActivityDay[];
}) {
  const skills = view === 'Main' || view === 'Subagents';
  const showTrend = days.length >= 7 && width >= 75 && (view === 'Overview' || skills);
  const spaced = width >= 105;
  const trendLabel = !showTrend ? '' : spaced ? '     Last 7d   ' : '  Last 7d';
  const installs = view === 'Unobserved' && width >= 44 ? '  Installations' : '';
  const columns = width - 2 - trendLabel.length - installs.length;
  const visible = [];
  for (let i = start; i < Math.min(data.length, start + page); i++) {
    visible.push(<TableRow key={i} item={data[i]} index={i} active={i === activeRow} view={view} names={names}
      width={width} columns={columns} installs={installs} showTrend={showTrend} days={days} />);
  }
  const header = rowText(columns, view, names, undefined, 0, width - 2);
  return <box flexDirection="column">
    <box height={1} backgroundColor={surfaces.heading}>
      <text fg={colors.muted} wrapMode="none"><b>{`  ${header.text}${trendLabel}${installs}`}</b></text>
    </box>
    {visible}
  </box>;
});

export function Select({ count, activeIndex, selectedIndex, width, page, label }: {
  count: number; activeIndex: number; selectedIndex?: number; width: number; page: number;
  label: (index: number) => string;
}) {
  const start = Math.floor(activeIndex / page) * page;
  const options = [];
  for (let i = start; i < Math.min(count, start + page); i++) {
    const active = i === activeIndex;
    const selected = i === selectedIndex;
    const color = active ? colors.selected : selected ? colors.accent : colors.normal;
    options.push(<box key={i} height={1} flexDirection="row" backgroundColor={active ? surfaces.selection : surfaces.background}>
      <text fg={active ? colors.active : colors.accent} bg={active ? colors.accent : surfaces.background}>{active ? '›' : ' '}</text>
      <text fg={color} wrapMode="none">{selectedIndex === undefined ? ' ' :
        <span fg={selected ? colors.accent : colors.muted}>{selected ? ' ● ' : ' ○ '}</span>}
        {fitIdentifier(label(i), width - (selectedIndex === undefined ? 2 : 4))}</text>
    </box>);
  }
  return <box flexDirection="column">{options}</box>;
}
