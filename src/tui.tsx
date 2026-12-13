import { basename, dirname } from 'node:path';
import type { Inspection, LocalFile } from './inspect';
import { createCliRenderer, type CliRenderer } from '@opentui/core';
import { createRoot, flushSync } from '@opentui/react';
import type { ReactNode } from 'react';
import type { Days, GetReport, Report } from './model';
import { diagnostic } from './diagnostics';
import { cell, clip, trend, wrap, type Line } from './view';
import { masthead, overviewStatus, overviewSummary, section, shortcuts } from './chrome';
import { Lines } from './ui/lines';
import { listInsight } from './ui/insights';
import { Loading } from './ui/loading';
import { Overview } from './ui/overview';
import { Badge, Divider, Select, Table, Tabs } from './ui/termcn';
import { colors, surfaces } from './ui/theme';
import {
  detailLines, displayNames, emptyMessage, helpLines, items, label, matches, order, overviewStats, sameItem, tabs, warningDetails,
  type DisplayNames, type Item, type OverviewStats, type Tab, type View,
} from './dashboard';

const periods: Days[] = [7, 30, 90, 0];
const allProjects = 'All projects';
const periodLabel = (days: Days) => days ? `${days} days` : 'All time';
const periodOptions = periods.map(periodLabel);
type Mode = 'list' | 'project' | 'period' | 'detail' | 'trend' | 'help' | 'warnings' | 'locations' | 'warning';

function chartChanged(a: Report | undefined, b: Report) {
  if (!a || a.activity.daily.length !== b.activity.daily.length) return true;
  return b.activity.daily.some((d, i) => {
    const old = a.activity.daily[i];
    return d.date !== old.date || d.loads !== old.loads || d.via.command !== old.via.command || d.via.read !== old.via.read;
  });
}

function move(key: string, current: number, max: number, page: number): number | undefined {
  switch (key) {
    case 'k': case 'up': return Math.max(0, current - 1);
    case 'j': case 'down': return Math.min(max, current + 1);
    case 'pageup': return Math.max(0, current - page);
    case 'pagedown': return Math.min(max, current + page);
    case 'home': return 0;
    case 'end': return max;
  }
}

export async function runTui(getReport: GetReport, options: { renderer?: CliRenderer; motion?: boolean; inspection?: Inspection } = {}): Promise<void> {
  const { inspection } = options;
  const renderer = options.renderer ?? await createCliRenderer({
    exitOnCtrlC: true, useMouse: false, consoleMode: 'disabled', backgroundColor: surfaces.background,
  });
  const root = createRoot(renderer);

  let days: Days = 30;
  let project: string | null = null;
  let report: Report | undefined;
  let names: DisplayNames;
  let loading = false;
  let pending: Promise<void> | undefined;
  const lifetime = new AbortController();
  let error: string | undefined;
  let tab: Tab = '1';
  let view: View = tabs[tab].views[0];
  let filtered = false;
  let stats: OverviewStats;
  let summaryLines: Line[] = [];
  let summaryWidth = 0;
  let status: Line;
  let mode: Mode = 'list';
  let query = '';
  let searching = false;
  let draft = '';
  let beforeSearch: Item | undefined;
  let list: Item[] = [];
  let rows: Item[] = [];
  let selected = 0;
  let top = 0;
  let position = 0;
  let warningIndex = 0;
  let files: LocalFile[] = [];
  let fileIndex = 0;
  let notice = '';
  let acting = false;
  let page = 1;
  let limit = 0;
  let document: Line[] = [];
  let documentWidth = 0;
  let motion = options.motion ?? true;
  let timer: NodeJS.Timeout | undefined;
  let frame = 3;
  let targetScope = '';
  let requestedDays: Days = days;
  let requestedProject: string | null = null;
  let chartHeight = 0;

  function stopAnimation() {
    clearInterval(timer);
    timer = undefined;
    frame = 3;
  }

  function animate() {
    stopAnimation();
    if (chartHeight) {
      frame = 0;
      const start = performance.now();
      timer = setInterval(() => {
        frame = Math.min(3, Math.floor((performance.now() - start) / 60));
        if (frame === 3) stopAnimation();
        draw();
      }, 60);
    }
  }

  function filter(name: string, previous?: Item) {
    if (!report) return;
    const needle = name.trim().toLowerCase();
    rows = needle ? list.filter(item => matches(item, needle)) : list;
    const match = previous ? rows.findIndex(item => sameItem(item, previous)) : -1;
    selected = Math.max(0, match);
    if (match < 0) {
      top = 0;
      if (mode === 'trend' || mode === 'detail') open('list');
    }
    documentWidth = 0;
  }

  function onSearch(value: string) {
    if (!searching || draft === value) return;
    draft = value;
    filter(draft);
    draw();
  }

  function tooSmall() {
    return renderer.terminalWidth < 36 || renderer.terminalHeight < 11;
  }

  function draw() {
    if (renderer.isDestroyed) return;
    const width = renderer.terminalWidth - 2;
    const height = renderer.terminalHeight;
    chartHeight = 0;
    if (tooSmall()) {
      const hint = searching ? 'Esc cancel search · need 36×11' : 'Resize to 36×11 · q quit';
      flushSync(() => root.render(<text fg={colors.warning} wrapMode="none">{clip(hint, Math.max(1, width))}</text>));
      return;
    }
    if (!report && loading) {
      flushSync(() => root.render(<Loading scope={targetScope} width={width} motion={motion} />));
      return;
    }
    const projectLabel = project === null ? allProjects : mode === 'detail' ? project : names.project(project);
    const diagnostics = mode === 'warnings' || mode === 'locations' || mode === 'warning';
    const header = masthead(diagnostics ? 'All projects · all time' : `${periodLabel(days)} · ${projectLabel}`, width);
    const roomy = height >= 20;
    const footer: Line[] = [];
    const activeQuery = searching ? draft : query;
    const current = rows[selected];
    let body: ReactNode;
    let available = height - 1 - Number(roomy);

    if (!report || error !== undefined) {
      const lines: Line[] = [];
      for (const text of wrap(`× Could not load ${targetScope}`, width)) lines.push({ text, tone: 'error' });
      for (const text of wrap(error!, width)) lines.push({ text });
      footer.push(report ? shortcuts('r retry', 'Esc back', 'q quit') : shortcuts('r retry', 'q quit'));
      body = <Lines lines={lines} width={width} />;
    } else if (mode === 'warnings') {
      const { diagnostics: groups, warnings } = report;
      limit = Math.max(0, groups.length - 1);
      position = Math.min(position, limit);
      page = available - 4;
      const sourceWidth = Math.min(20, Math.floor(width / 4));
      const countWidth = Math.max(width < 48 ? 1 : 5, String(warnings).length);
      const row = (source: string, issue: string, count: string) =>
        `${cell(source, sourceWidth)} ${cell(issue, width - sourceWidth - countWidth - 4)} ${count.padStart(countWidth)}`;
      if (groups.length) footer.push(shortcuts(`${position + 1}/${groups.length}`, '↑↓ select', inspection ? 'Enter files' : 'Enter details'));
      footer.push(shortcuts('r rescan', 'Esc back', 'q quit'));
      body = <>
        <box height={1} flexDirection="row" gap={1}>
          <Badge>Scan diagnostics</Badge>
          <Divider />
          <text fg={warnings ? colors.warning : colors.muted}>{`${warnings} warning${warnings === 1 ? '' : 's'}`}</text>
        </box>
        {groups.length ? <>
          <box height={1} backgroundColor={surfaces.heading}>
            <text fg={colors.muted}>{`  ${row('Source', 'Issue', width < 48 ? '#' : 'Count')}`}</text>
          </box>
          <Select count={groups.length} activeIndex={position} width={width} page={page}
            label={i => row(groups[i].agent ?? 'Skills', groups[i].issue, String(groups[i].count))} />
        </> : <text fg={colors.read}>✓ No scan warnings.</text>}
      </>;
    } else if (mode === 'locations') {
      const group = report.diagnostics[warningIndex];
      limit = files.length - 1;
      page = available - 5;
      footer.push(shortcuts(`${position + 1}/${files.length}`, '↑↓ select', 'Enter inspect'),
        notice ? { text: notice, tone: 'highlight' } : shortcuts('o folder', 'c copy full path'),
        shortcuts('r rescan', 'Esc back', 'q quit'));
      body = <>
        <Badge>{clip(`${group.agent ?? 'Skills'} · ${group.issue}`, width)}</Badge>
        <text height={1} fg={colors.muted}>{`Affected locations: ${files.length}`}</text>
        <Select count={files.length} activeIndex={position} width={width} page={page} label={i => {
          const { label, count } = files[i];
          const suffix = count > 1 ? ` ×${count}` : '';
          const room = width - 2 - suffix.length;
          if (Bun.stringWidth(label) <= room) return label + suffix;
          const tail = `…/${basename(dirname(label))}/${basename(label)}`;
          return clip(Bun.stringWidth(tail) <= room ? tail : `…/${basename(label)}`, room) + suffix;
        }} />
      </>;
    } else if (mode === 'period' || mode === 'project') {
      const period = mode === 'period';
      const projects = report.projects;
      limit = period ? periods.length - 1 : projects.length;
      page = available - 2;
      footer.push(shortcuts('↑↓ select', 'Enter apply', 'Esc cancel'));
      body = <>
        <box flexDirection="row" height={1} gap={1}>
          <Badge>{period ? '◷ Select period' : '▱ Select project'}</Badge>
          <Divider />
          <text fg={colors.highlight}>{`${position + 1}/${limit + 1}`}</text>
        </box>
        <Select count={limit + 1} activeIndex={position} width={width} page={page}
          selectedIndex={period ? periods.indexOf(days) : project === null ? 0 : projects.indexOf(project) + 1}
          label={i => period ? periodOptions[i] : i ? names.project(projects[i - 1]) : allProjects} />
      </>;
    } else if (mode !== 'list') {
      const canTrend = !diagnostics && current && 'daily' in current;
      if (documentWidth !== width) {
        if (mode === 'help') document = helpLines(report, width, motion);
        else if (mode === 'warning') document = warningDetails(report.diagnostics[warningIndex], width, files[fileIndex]);
        else if (mode === 'trend' && canTrend) document = trend(current, width, report.activity.daily);
        else document = detailLines(current, view, width);
        documentWidth = width;
      }
      const title = mode === 'trend' ? (width < 56 ? '↗ Trend' : '↗ Trend · unique sessions per day') : '◇ Details';
      const inspecting = mode === 'warning' && files.length > 0;
      page = available - 3 - Number(roomy) - Number(inspecting);
      limit = Math.max(0, document.length - page);
      position = Math.min(position, limit);
      const range = limit ? `${position + 1}–${position + page}/${document.length}` : '';
      const scroll = range ? [range, '↑↓ scroll'] : ['↑↓ scroll'];
      if (width >= (range ? range.length + 32 : 52)) scroll.push('PgUp/PgDn', 'Home/End');
      footer.push(shortcuts(...scroll));
      if (inspecting) footer.push(notice ? { text: notice, tone: 'highlight' } : shortcuts('o folder', 'c copy full path'));
      if (mode === 'warning') footer.push(shortcuts('r rescan', 'Esc back', 'q quit'));
      else if (canTrend && mode !== 'help') footer.push(shortcuts(mode === 'trend' ? 't details' : 't trend', 'Esc back', 'q quit'));
      else footer.push(shortcuts('Esc back', 'q quit'));
      body = <>
        <Badge>{mode === 'help' ? '? Help · Sikill' : mode === 'warning' ? 'Scan diagnostics · Details' : clip(`${title} · ${label(current)}`, width)}</Badge>
        {roomy && <box height={1} flexDirection="row"><Divider /></box>}
        <Lines lines={document.length ? document.slice(position, position + page) : [{ text: 'No daily data yet.' }]} width={width} />
      </>;
    } else {
      const { warnings, incompleteSessions } = report;
      const emptyOverview = view === 'Overview' && !rows.length && !activeQuery;
      if (searching) {
        footer.push({ text: '⌕ Search', tone: 'accent' }, shortcuts('Enter apply', 'Esc cancel'));
      } else {
        if (warnings) footer.push({
          text: width >= 64 ? `! Scan warnings: ${warnings} overall · w details · ${incompleteSessions} incomplete in view`
            : `! ${warnings} warnings [w] · ${incompleteSessions} incomplete`,
          tone: 'warning',
        });
        else if (incompleteSessions) footer.push({ text: `! ${incompleteSessions} incomplete sessions in view`, tone: 'warning' });
        const multiple = tabs[tab].views.length > 1;
        const motionKey = `m motion:${motion ? 'on' : 'off'}`;
        if (emptyOverview) {
          footer.push(shortcuts('d period', 'p project', 'r refresh'), shortcuts('←→ tabs', '? help', 'q quit'));
        } else if (width >= 70) {
          // Keep both rows on the same column stops as contextual shortcuts change.
          const trendKey = current && 'daily' in current ? 't trend' : '';
          footer.push(
            shortcuts('↑↓ select', 'Enter details', '/ search', 'd period ', 'p project'.padEnd(width - 55), '? help'),
            shortcuts('←→ tabs  ', (multiple ? 'Tab view' : trendKey).padEnd(13), (multiple ? trendKey : '').padEnd(8),
              'r refresh', motionKey.padEnd(width - 55), 'q quit'),
          );
        } else if (width >= 58) {
          footer.push(shortcuts('↑↓ select', 'Enter details', '/ search', 'd period', 'p project'));
          const keys = ['←→ tabs'];
          if (multiple) keys.push('Tab view');
          footer.push(shortcuts(...keys, 'r refresh', motionKey, '? help', 'q quit'));
        } else {
          footer.push(shortcuts('↑↓ select', 'Enter details', '/ search'),
            multiple ? shortcuts('←→ tabs', 'Tab view', '? help', 'q quit') : shortcuts('←→ tabs', '? help', 'q quit'));
        }
      }
      const count = rows.length;
      // Reserve the navigation, section label, optional table header and fixed footer.
      available -= 2 + Number(roomy) + Number(count > 0) + footer.length;
      const insight = roomy && !activeQuery ? listInsight(view, current, width, report.activity) : null;
      if (insight) available -= 2;
      let summary: ReactNode;
      const wideOverview = view === 'Overview' && !activeQuery && width >= 76;
      if (view === 'Impact' && !activeQuery) {
        const { tasks, observed, eligible } = report.coverage;
        const evidence = filtered ? `All tasks: ${observed}/${tasks} observed` : `Evidence: ${observed}/${tasks} task${tasks === 1 ? '' : 's'}`;
        const scope = ` · ${eligible} eligible for comparison`;
        const unknown = `${tasks - observed} unknown`;
        const showScope = evidence.length + scope.length + 2 <= width;
        const showUnknown = showScope && evidence.length + scope.length + unknown.length + 4 <= width;
        summary = <box height={1} marginBottom={roomy ? 1 : 0} backgroundColor={surfaces.heading}
          flexDirection="row" justifyContent="space-between">
          <text fg={colors.normal} wrapMode="none"><span fg={colors.highlight}>▌ </span>{clip(evidence, width - 2)}
            {showScope && <span fg={colors.muted}>{scope}</span>}
          </text>
          {showUnknown && <text fg={colors.highlight}>{unknown}</text>}
        </box>;
        available -= 1 + Number(roomy);
      } else if (view === 'Overview' && !activeQuery) {
        if (summaryWidth !== width) {
          status = overviewStatus(stats, wideOverview ? Math.floor(width / 2) : width);
          summaryLines = [overviewSummary(report, width, wideOverview)];
          if (!wideOverview) summaryLines.push(status);
          if (stats.totals.length <= width) {
            const inset = wideOverview && stats.totals.length + 2 <= width ? '  ' : '';
            summaryLines.push({ text: inset + stats.totals, tone: 'muted' });
          }
          summaryWidth = width;
        }
        available -= summaryLines.length;
        const chartChrome = 1 + Number(roomy);
        const space = Math.min(13, Math.floor(height * 0.36), available - count - chartChrome);
        if (report.activity.total && space >= 5 && width >= 40) {
          chartHeight = space;
          available -= chartHeight + chartChrome;
        }
        summary = <Overview activity={report.activity} summary={summaryLines} width={width}
          chartHeight={chartHeight} frame={frame} roomy={roomy} wide={wideOverview} />;
      }
      page = Math.max(1, available);
      limit = Math.max(0, count - 1);
      top = Math.max(0, Math.min(count - page, selected, Math.max(top, selected - page + 1)));
      const index = `${count ? selected + 1 : 0}/${count}`;
      const room = width - index.length - 2;
      const heading: Line = emptyOverview ? { text: 'No activity', tone: 'accent' } : section(tab, view, filtered, activeQuery, room);
      const headingWidth = Math.min(room, Bun.stringWidth(heading.text));
      let content: ReactNode;
      if (count) {
        content = <Table view={view} data={rows} names={names} width={width} start={top} page={page} activeRow={selected} days={report.activity.daily} />;
      } else {
        const message = activeQuery ? searching ? 'No matches. Try another search.' : 'No matches. Press Esc to clear the search.'
          : emptyMessage(report, view, filtered);
        const lines = wrap(`○ ${message}`, width).slice(0, page).map(text => ({ text, tone: 'muted' as const }));
        content = <Lines lines={lines} width={width} />;
      }
      body = <>
        <Tabs activeTab={tab} width={width} />
        {roomy && <box height={1} />}
        {insight && <>{insight}<box height={1} /></>}
        {summary}
        {roomy && (chartHeight > 0 || emptyOverview) && <box height={1} />}
        <box flexDirection="row" height={1} gap={1}>
          <Lines lines={[heading]} width={headingWidth} />
          <Divider />
          {wideOverview && <Lines lines={[status]} width={status.text.length} />}
          {wideOverview && count > 0 && <text fg={colors.rule}>│</text>}
          {!emptyOverview && <text fg={colors.highlight}>{index}</text>}
        </box>
        {content}
      </>;
    }

    // Flush before the next key: search must own focus as soon as '/' returns.
    flushSync(() => root.render(
      <box width="100%" height="100%" flexDirection="column" paddingX={1}>
        <Lines lines={[header]} width={width} />
        {roomy && (mode !== 'list' || !report || error !== undefined) && <box height={1} />}
        {body}
        <box flexGrow={1} />
        <box backgroundColor={surfaces.heading} height={loading ? 2 : footer.length}>
          {loading ? <Loading scope={targetScope} width={width} motion={motion} compact /> : <Lines lines={footer} width={width} />}
        </box>
        {searching && <input position="absolute" left={10} bottom={1} width={width - 9} focused
          value={draft} onInput={onSearch} placeholder="Search this list"
          focusedBackgroundColor={surfaces.selection} focusedTextColor={colors.selected} placeholderColor={colors.muted} />}
      </box>
    ));
  }

  async function load(refresh: boolean, nextDays: Days, nextProject: string | null) {
    loading = true;
    error = undefined;
    requestedDays = nextDays;
    requestedProject = nextProject;
    targetScope = `${periodLabel(nextDays)} · ${nextProject === null ? allProjects : names.project(nextProject)}`;
    const previous = report;
    stopAnimation();
    draw();
    try {
      report = await getReport(nextDays, nextProject, refresh, lifetime.signal);
    } catch (cause) {
      error = diagnostic(cause);
    } finally {
      loading = false;
    }
    if (renderer.isDestroyed) return;
    if (error === undefined && report) {
      days = nextDays;
      project = nextProject;
      names = displayNames(report);
      stats = overviewStats(report);
      summaryWidth = 0;
      list = items(report, view, filtered, stats.unobserved);
      filter(query, refresh ? rows[selected] : undefined);
      if (mode === 'warnings' || mode === 'locations' || mode === 'warning') {
        const group = previous?.diagnostics[mode === 'warnings' ? position : warningIndex];
        const match = report.diagnostics.findIndex(item => item.agent === group?.agent && item.code === group.code);
        if (mode === 'warnings' || match < 0) open('warnings', Math.max(0, match));
        else {
          warningIndex = match;
          const path = files[mode === 'locations' ? position : fileIndex]?.path;
          files = inspection?.files(report.diagnostics[match]) ?? [];
          const index = files.findIndex(file => file.path === path);
          if (!files.length) open('warning');
          else if (mode === 'locations' || index < 0) open('locations', Math.max(0, index));
          else fileIndex = index;
        }
      }
      documentWidth = 0;
      if (motion && view === 'Overview' && !query && chartChanged(previous, report)) {
        frame = 0;
        draw();
        animate();
        return;
      }
    }
    draw();
  }

  function open(next: Mode, at = 0) {
    mode = next;
    if (next !== 'locations' && next !== 'warning') files = [];
    position = at;
    documentWidth = 0;
    if (next === 'list') document = [];
  }

  renderer.on('resize', draw);
  renderer.keyInput.on('keypress', key => {
    const { name } = key;
    if (tooSmall() && name !== (searching ? 'escape' : 'q')) return;
    const enter = name === 'return' || name === 'enter' || name === 'linefeed';
    if (searching) {
      if (name !== 'escape' && !enter) return;
      key.preventDefault();
      if (enter) query = draft.trim();
      searching = false;
      filter(query, enter ? rows[selected] : beforeSearch);
      beforeSearch = undefined;
      return draw();
    }
    if (key.ctrl || key.meta || key.super) return;
    if (name === 'q') return renderer.destroy();
    if (name === 'm') {
      motion = !motion;
      documentWidth = 0;
      stopAnimation();
      return draw();
    }
    if (loading || acting) return;
    notice = '';
    stopAnimation();
    if (name === 'r') {
      if (mode === 'period' || mode === 'project') open('list');
      pending = error !== undefined ? load(true, requestedDays, requestedProject) : load(true, days, project);
      return;
    }
    if (!report) return;
    if (error !== undefined) {
      if (name === 'escape') error = undefined;
      return draw();
    }
    if ((name === 'o' || name === 'c') && inspection && files.length) {
      const file = files[mode === 'locations' ? position : fileIndex];
      acting = true;
      notice = name === 'c' ? 'Copying path…' : 'Opening folder…';
      draw();
      void inspection.perform(name, file).then(message => {
        acting = false;
        notice = message;
        draw();
      });
      return;
    }
    const listing = mode === 'list';
    const target = move(name, listing ? selected : position, limit, page);
    if (target !== undefined) {
      if (listing) selected = target;
      else position = target;
    } else if (name === 'escape') {
      if (mode === 'warning' && files.length) open('locations', fileIndex);
      else if (mode === 'warning' || mode === 'locations') open('warnings', warningIndex);
      else if (!listing) open('list');
      else if (query) {
        query = '';
        filter(query, rows[selected]);
      }
    } else if (mode === 'period' || mode === 'project') {
      if (!enter) return;
      const nextDays = mode === 'period' ? periods[position] : days;
      const nextProject = mode === 'project' ? report.projects[position - 1] ?? null : project;
      open('list');
      pending = load(false, nextDays, nextProject);
      return;
    } else if (mode === 'warnings') {
      if (!enter || !report.diagnostics.length) return;
      warningIndex = position;
      files = inspection?.files(report.diagnostics[position]) ?? [];
      open(files.length ? 'locations' : 'warning');
    } else if (mode === 'locations') {
      if (!enter) return;
      fileIndex = position;
      open('warning');
    } else if (name === 't' && mode !== 'help' && mode !== 'warning' && rows[selected] && 'daily' in rows[selected]) {
      open(mode === 'trend' ? 'detail' : 'trend');
    } else if (!listing) return;
    else if (key.sequence === '?' || name === '?') open('help');
    else if (name === 'w') open('warnings');
    else if (enter && rows[selected]) open('detail');
    else if (name === 'p') open('project', project === null ? 0 : report.projects.indexOf(project) + 1);
    else if (name === 'd') open('period', periods.indexOf(days));
    else if (name === '/' || key.sequence === '/') {
      key.preventDefault();
      beforeSearch = rows[selected];
      draft = query;
      searching = true;
    } else if (name === 'f' && (view === 'Impact' || view === 'Pairs')) {
      filtered = !filtered;
      list = items(report, view, filtered, stats.unobserved);
      filter(query, rows[selected]);
    } else if (name === 'tab' || name === 'left' || name === 'right' || Object.hasOwn(tabs, name)) {
      if (name === 'tab') {
        const views: readonly View[] = tabs[tab].views;
        if (views.length === 1) return;
        view = views[(views.indexOf(view) + (key.shift ? -1 : 1) + views.length) % views.length];
      } else {
        const direction = name === 'left' ? -1 : 1;
        tab = Object.hasOwn(tabs, name) ? name as Tab : order[(order.indexOf(tab) + direction + order.length) % order.length];
        view = tabs[tab].views[0];
      }
      filtered = false;
      query = '';
      open('list');
      list = items(report, view, filtered, stats.unobserved);
      filter(query);
    } else return;
    draw();
  });

  pending = load(true, days, project);
  try {
    await renderer.closed;
  } finally {
    stopAnimation();
    lifetime.abort();
    await pending;
  }
}
