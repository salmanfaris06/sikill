import { bg, createCliRenderer, fg, InputRenderable, InputRenderableEvents, StyledText, TextRenderable, type CliRenderer } from '@opentui/core';
import type { Days, GetReport, Report } from './model';
import { clip, trend, wrap, type Line, type Segment, type Tone } from './view';
import { overviewChart, statsLines } from './charts';
import { detailLines, emptyMessage, helpLines, items, label, matches, order, rowText, sameItem, tabs, type Item, type Tab } from './dashboard';

const periods: Days[] = [7, 30, 90, 0];
const allProjects = 'All projects';
const periodLabel = (days: Days) => days ? `${days} days` : 'All time';
const ink = {
  normal: fg('#d6dee7'), muted: fg('#99acbf'), accent: fg('#8ddce6'), warning: fg('#ffcf86'),
  read: fg('#71dfb2'), command: fg('#ffad89'), other: fg('#b0afff'), rule: fg('#526573'),
  selected: (text: string) => bg('#263e50')(fg('#f5ffff')(text)),
};
const fade = [
  { read: fg('#49856f'), command: fg('#996e5e'), other: fg('#777599') },
  { read: fg('#5fbb97'), command: fg('#d69072'), other: fg('#9493d7') },
  { read: fg('#6cd5ab'), command: fg('#f3a482'), other: fg('#a7a6f3') },
  ink,
];
type Mode = 'list' | 'project' | 'period' | 'detail' | 'trend' | 'help';

function nav(tab: Tab, width: number): Line {
  const index = order.indexOf(tab);
  let start = index, end = index + 1;
  let size = tabs[tab].length + 4;
  for (let distance = 1; distance < order.length; distance++) {
    for (const i of [index - distance, index + distance]) {
      if (i < 0 || i >= order.length || (i !== start - 1 && i !== end)) continue;
      const extra = tabs[order[i]].length + 5;
      if (size + extra > width) continue;
      size += extra;
      if (i < start) start--; else end++;
    }
  }
  const spans = order.slice(start, end).map((key): Segment => ({
    text: key === tab ? `[${key} ${tabs[key]}]` : ` ${key} ${tabs[key]} `,
    tone: key === tab ? 'accent' : 'muted',
  }));
  return { text: spans.map(s => s.text).join(''), spans };
}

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

export async function runTui(getReport: GetReport, options: { renderer?: CliRenderer; motion?: boolean } = {}): Promise<void> {
  const renderer = options.renderer ?? await createCliRenderer({
    exitOnCtrlC: true, useMouse: false, consoleMode: 'disabled', backgroundColor: '#0f141b',
  });
  const screen = new TextRenderable(renderer, { width: '100%', height: '100%', wrapMode: 'none' });
  const search = new InputRenderable(renderer, {
    position: 'absolute', left: 9, bottom: 1, visible: false, placeholder: 'Search this list',
    focusedBackgroundColor: '#204455', focusedTextColor: '#f2ffff', placeholderColor: '#a7b8ca',
  });
  renderer.root.add(screen);
  renderer.root.add(search);

  let days: Days = 30;
  let project: string | null = null;
  let report: Report | undefined;
  let loading = false;
  let pending: Promise<void> | undefined;
  const lifetime = new AbortController();
  let calendarDate: string | undefined;
  let calendarScroll = 0;
  let followDate = false;
  let error: string | undefined;
  let tab: Tab = 'o';
  let mode: Mode = 'list';
  let query = '';
  let searching = false;
  let beforeSearch: Item | undefined;
  let rows: Item[] = [];
  let selected = 0;
  let top = 0;
  let position = 0;
  let page = 1;
  let limit = 0;
  let document: Line[] = [];
  let documentWidth = 0;
  let motion = options.motion ?? true;
  let timer: NodeJS.Timeout | undefined;
  let frame = 3;
  let spinner = 0;
  let targetScope = '';
  let requestedDays: Days = days;
  let requestedProject: string | null = null;
  let chart: Line[] = [];
  let chartWidth = 0;

  function stopAnimation() {
    clearInterval(timer);
    timer = undefined;
    frame = 3;
  }

  function animate() {
    stopAnimation();
    if (!motion) return;
    if (loading) {
      timer = setInterval(() => { spinner = (spinner + 1) % 4; draw(); }, 100);
    } else if (tab === 'o' && mode === 'list' && report?.activity.total && chart.length) {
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
    if (tab === 'a') {
      rows = report.activity.daily;
      const found = report.activity.daily.findIndex(day => day.date === calendarDate);
      selected = found < 0 ? Math.max(0, rows.length - 1) : found;
      calendarDate = report.activity.daily[selected]?.date;
      if (!calendarDate && mode === 'detail') open('list');
      documentWidth = 0;
      return;
    }
    rows = items(report, tab);
    const needle = name.trim().toLowerCase();
    if (needle) rows = rows.filter(item => matches(item, needle));
    const match = previous ? rows.findIndex(item => sameItem(item, previous)) : -1;
    selected = Math.max(0, match);
    if (match < 0) {
      top = 0;
      if (mode === 'trend' || mode === 'detail') open('list');
    }
    documentWidth = 0;
  }

  function paint(tone: Tone) {
    return tone === 'read' || tone === 'command' || tone === 'other' ? fade[frame][tone] : ink[tone];
  }

  function show(lines: Line[], width: number) {
    const chunks = [];
    for (const [index, line] of lines.entries()) {
      const newline = index + 1 < lines.length ? '\n' : '';
      if (line.spans) {
        chunks.push(ink.normal(' '));
        let left = width;
        for (const span of line.spans) {
          if (!left) break;
          const value = clip(span.text, left);
          chunks.push(paint(span.tone ?? 'normal')(value));
          left -= Bun.stringWidth(value);
        }
        if (newline) chunks.push(ink.normal(newline));
      } else {
        const value = clip(line.text, width);
        const fill = line.tone === 'selected' ? ' '.repeat(width - Bun.stringWidth(value)) : '';
        chunks.push(ink[line.tone ?? 'normal'](` ${value}${fill}${newline}`));
      }
    }
    screen.content = new StyledText(chunks);
  }

  function draw() {
    if (renderer.isDestroyed) return;
    const width = renderer.terminalWidth - 2;
    const height = renderer.terminalHeight;
    const small = width < 34 || height < 11;
    search.visible = searching && !small;
    if (small) {
      const hint = searching ? 'Esc cancel search · need 36×11' : 'Resize to 36×11 · q quit';
      show([{ text: hint, tone: 'warning' }], Math.max(1, width));
      return;
    }
    const progress = `${motion ? '◐◓◑◒'[spinner] + ' ' : ''}Loading ${targetScope}`;
    const scope = `${periodLabel(days)} · ${project ?? allProjects}`;
    const head = `Sikill  ──  ${scope}`;
    const lines: Line[] = [{ text: head + ' ' + '─'.repeat(Math.max(0, width - Bun.stringWidth(head) - 1)), tone: 'accent' }];
    if (!report || error !== undefined) {
      if (error !== undefined) {
        lines.push({ text: `Could not load ${targetScope}`, tone: 'warning' });
        for (const text of wrap(error, width).slice(0, height - 4)) lines.push({ text });
        lines.push({ text: 'r retry  q quit' + (report ? '  Esc back' : ''), tone: 'accent' });
      } else lines.push({ text: progress, tone: 'read' }, { text: 'q quit  m motion' });
      return show(lines, width);
    }

    const menu = mode === 'period' || mode === 'project';
    const calendar = tab === 'a' && mode === 'list';
    const reading = mode === 'detail' || mode === 'trend' || mode === 'help' || calendar;
    const current = rows[selected];
    const activeQuery = searching ? search.value : query;
    const footer: Line[] = [];
    let count: number;
    if (menu) {
      count = mode === 'period' ? periods.length : report.projects.length + 1;
      lines.push({ text: `${mode === 'period' ? 'Select period' : 'Select project'}  ·  ${position + 1}/${count}` });
      footer.push({ text: '↑↓ select  Enter apply  Esc cancel', tone: 'accent' });
    } else if (reading) {
      const canTrend = current && 'daily' in current;
      if (documentWidth !== width) {
        if (mode === 'help') document = helpLines(report, width, motion);
        else if (calendar) document = statsLines(report.activity, width, calendarDate);
        else if (mode === 'trend' && canTrend) document = trend(current, width, report.activity.daily);
        else document = detailLines(current, tab, width);
        documentWidth = width;
      }
      count = document.length;
      if (mode === 'help') lines.push({ text: 'Help · Sikill', tone: 'accent' });
      else if (calendar) lines.push(nav(tab, width));
      else lines.push({ text: `${mode === 'trend' ? 'Trend · unique sessions per day' : 'Details'} · ${label(current)}`, tone: 'accent' });
      if (calendar && current) footer.push({ text: `▣ ${calendarDate}  [ ] day  Enter hours`, tone: 'read' });
      footer.push({ text: '↑↓ scroll  PgUp/PgDn  Home/End', tone: 'muted' });
      const toggle = mode === 'trend' ? 't details  ' : canTrend && mode !== 'help' ? 't trend  ' : '';
      footer.push({ text: mode === 'list' ? (width >= 48 ? '←→ tabs  d period  p project  ? help  q quit' : '←→ tabs  ? help  q quit') : `${toggle}Esc back  q quit`, tone: 'accent' });
    } else {
      count = rows.length;
      lines.push(nav(tab, width));
      const { activity: a, mainSessions } = report;
      if (searching) {
        search.width = width - 8;
        footer.push({ text: 'Search:', tone: 'accent' }, { text: 'Enter apply  Esc cancel', tone: 'muted' });
      } else {
        if (width >= 72) footer.push({
          text: `Scan warnings: ${report.warnings} overall · Incomplete sessions: ${report.incompleteSessions} in view`,
          tone: report.warnings || report.incompleteSessions ? 'warning' : 'muted',
        });
        footer.push({ text: width >= 56 ? '↑↓ select  Enter details  / search  d period  p project' : '↑↓ select  Enter details  / search', tone: 'accent' });
        footer.push({ text: width >= 56 ? `←→ tabs  r refresh  m motion:${motion ? 'on' : 'off'}  ? help  q quit` : '←→ tabs  ? help  q quit', tone: 'accent' });
      }
      if (tab === 'i' && !activeQuery) {
        const { tasks, observed, eligible } = report.coverage;
        const evidence = `Evidence: ${observed}/${tasks} task${tasks === 1 ? '' : 's'}`;
        const scope = ` · ${eligible} eligible for comparison`;
        lines.push({ text: evidence + (width >= evidence.length + scope.length ? scope : ''), tone: 'accent' });
      }
      if (tab === 'o' && !activeQuery) {
        const chartHeight = Math.min(13, Math.floor(height * 0.39), height - footer.length - 8);
        const heading = 'Daily loads · main sessions   │   ';
        const status = `${mainSessions} session${mainSessions === 1 ? '' : 's'} · ${report.main.length} skill${report.main.length === 1 ? '' : 's'} · ${a.total} load${a.total === 1 ? '' : 's'}`;
        lines.push({ text: width >= heading.length + status.length ? heading + status : status, tone: 'accent' });
        if (chartHeight >= 5 && width >= 40) {
          if (chartWidth !== width || chart.length !== chartHeight) {
            chart = overviewChart(a, width, chartHeight);
            chartWidth = width;
          }
          lines.push(...chart);
        }
      }
      const index = `${count ? selected + 1 : 0}/${count}`;
      const section = activeQuery ? `Search: ${activeQuery}` : tab === 'o' ? 'Ranking · unique sessions'
        : tab === 'i' ? 'Impact · evidence per task' : tabs[tab];
      const bar = `─ ${clip(section, width - index.length - 5)} `;
      lines.push({ text: bar + '─'.repeat(Math.max(0, width - Bun.stringWidth(bar) - index.length - 1)) + ' ' + index, tone: 'muted' });
      if (count) lines.push({ text: `  ${rowText(width - 2, tab)}`, tone: 'accent' });
    }

    if (loading) footer[0] = { text: progress, tone: 'read' };
    page = Math.max(1, height - lines.length - footer.length);
    limit = Math.max(0, count - (reading ? page : 1));
    if (calendar && followDate) {
      const line = document.findIndex(l => l.spans?.some(s => s.tone === 'selected'));
      if (line >= 0) position = Math.min(line, Math.max(position, line - page + 1));
      followDate = false;
    }
    position = Math.min(position, limit);
    if (!reading && !menu) top = Math.max(0, Math.min(count - page, selected, Math.max(top, selected - page + 1)));
    const start = reading ? position : menu ? Math.floor(position / page) * page : top;
    if (reading && count > page && !loading) {
      const hint = footer[footer.length - 2];
      hint.text = `${start + 1}–${start + page}/${count}  ${hint.text}`;
    }
    for (let i = start; i < Math.min(count, start + page); i++) {
      if (reading) lines.push(document[i]);
      else {
        const text = mode === 'period' ? periodLabel(periods[i])
          : mode === 'project' ? (i ? report.projects[i - 1] : allProjects)
            : rowText(width - 2, tab, rows[i], i + 1);
        const chosen = i === (menu ? position : selected);
        lines.push({ text: `${chosen ? '› ' : '  '}${text}`, tone: chosen ? 'selected' : undefined });
      }
    }
    if (!count) {
      const text = reading ? 'No daily data yet.' : activeQuery
        ? searching ? 'No matches. Try another search.' : 'No matches. Press Esc to clear the search.'
        : emptyMessage(report, tab);
      for (const part of wrap(text, width).slice(0, page)) lines.push({ text: part });
    }
    while (lines.length < height - footer.length) lines.push({ text: '' });
    show(lines.concat(footer), width);
  }

  async function load(refresh: boolean, nextDays: Days, nextProject: string | null) {
    loading = true;
    error = undefined;
    requestedDays = nextDays;
    requestedProject = nextProject;
    targetScope = `${periodLabel(nextDays)} · ${nextProject ?? allProjects}`;
    const previous = report;
    animate();
    draw();
    try {
      report = await getReport(nextDays, nextProject, refresh, lifetime.signal);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      loading = false;
      stopAnimation();
    }
    if (renderer.isDestroyed) return;
    if (error === undefined && report) {
      days = nextDays;
      project = nextProject;
      filter(query, refresh ? rows[selected] : undefined);
      chartWidth = 0;
      if (motion && tab === 'o' && !query && chartChanged(previous, report)) {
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
    position = at;
    documentWidth = 0;
    if (next === 'list') document = [];
  }

  search.on(InputRenderableEvents.INPUT, () => {
    if (!searching) return;
    filter(search.value);
    draw();
  });
  renderer.on('resize', draw);
  renderer.keyInput.on('keypress', key => {
    const { name } = key;
    const enter = name === 'return' || name === 'enter' || name === 'linefeed';
    if (searching) {
      if (name !== 'escape' && !enter) return;
      key.preventDefault();
      if (enter) query = search.value.trim();
      search.blur();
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
      if (loading) animate(); else stopAnimation();
      return draw();
    }
    if (loading) return;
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
    const listing = mode === 'list' && tab !== 'a';
    const target = move(name, listing ? selected : position, limit, page);
    if (target !== undefined) {
      if (listing) selected = target;
      else position = target;
    } else if (name === 'escape') {
      if (mode !== 'list') open('list', tab === 'a' && mode === 'detail' ? calendarScroll : 0);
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
    } else if (name === 't' && mode !== 'help' && rows[selected] && 'daily' in rows[selected]) {
      open(mode === 'trend' ? 'detail' : 'trend');
    } else if (mode !== 'list') return;
    else if (key.sequence === '?' || name === '?') open('help');
    else if (tab === 'a' && rows.length && (key.sequence === '[' || key.sequence === ']')) {
      selected = Math.max(0, Math.min(rows.length - 1, selected + (key.sequence === '[' ? -1 : 1)));
      calendarDate = report.activity.daily[selected].date;
      documentWidth = 0;
      followDate = true;
    } else if (enter && rows[selected]) {
      if (tab === 'a') calendarScroll = position;
      open('detail');
    } else if (name === 'p') open('project', project === null ? 0 : report.projects.indexOf(project) + 1);
    else if (name === 'd') open('period', periods.indexOf(days));
    else if (listing && (name === '/' || key.sequence === '/')) {
      key.preventDefault();
      beforeSearch = rows[selected];
      search.value = query;
      searching = true;
      search.visible = true;
      search.focus();
    } else if (name === 'tab' || name === 'left' || name === 'right' || Object.hasOwn(tabs, name)) {
      const direction = name === 'left' || key.shift ? -1 : 1;
      tab = Object.hasOwn(tabs, name) ? name as Tab : order[(order.indexOf(tab) + direction + order.length) % order.length];
      query = '';
      open('list');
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
