import './libc';
import { bg, createCliRenderer, fg, InputRenderable, InputRenderableEvents, StyledText, TextRenderable, type CliRenderer } from '@opentui/core';
import type { Days, GetReport, Report } from './model';
import { clip, fitIdentifier, trend, wrap, type Line, type Tone } from './view';
import { masthead, nav, overviewSummary, section, shortcuts } from './chrome';
import { overviewChart, statsLines } from './charts';
import { detailLines, displayNames, emptyMessage, helpLines, items, label, matches, order, rowText, sameItem, tabs, type DisplayNames, type Item, type Tab } from './dashboard';

const periods: Days[] = [7, 30, 90, 0];
const allProjects = 'All projects';
const periodLabel = (days: Days) => days ? `${days} days` : 'All time';
const ink = {
  normal: fg('#dce5f3'), muted: fg('#9aaac2'), rule: fg('#3b4b64'),
  accent: fg('#75ddff'), highlight: fg('#c5afff'), warning: fg('#ffcf75'), error: fg('#ff8c9c'),
  read: fg('#63e6bb'), command: fg('#ffab80'), other: fg('#b3a0ff'),
  active: (text: string) => bg('#75ddff')(fg('#0c1726')(text)),
  selected: (text: string) => bg('#203951')(fg('#eefaff')(text)),
};
const fade = [
  { read: fg('#49856f'), command: fg('#996e5e'), other: fg('#777599') },
  { read: fg('#5fbb97'), command: fg('#d69072'), other: fg('#9493d7') },
  { read: fg('#6cd5ab'), command: fg('#f3a482'), other: fg('#a7a6f3') },
  ink,
];
type Mode = 'list' | 'project' | 'period' | 'detail' | 'trend' | 'help';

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
    exitOnCtrlC: true, useMouse: false, consoleMode: 'disabled', backgroundColor: '#0d1320',
  });
  const screen = new TextRenderable(renderer, { width: '100%', height: '100%', wrapMode: 'none' });
  const search = new InputRenderable(renderer, {
    position: 'absolute', left: 10, bottom: 1, visible: false, placeholder: 'Search this list',
    focusedBackgroundColor: '#203951', focusedTextColor: '#eefaff', placeholderColor: '#aabbcf',
  });
  renderer.root.add(screen);
  renderer.root.add(search);

  let days: Days = 30;
  let project: string | null = null;
  let report: Report | undefined;
  let names: DisplayNames;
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
  let list: Item[] = [];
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
    const progress = `${motion ? '◐◓◑◒'[spinner] : '◷'} Loading ${targetScope}`;
    const projectLabel = project === null ? allProjects : mode === 'detail' ? project : names.project(project);
    const lines: Line[] = [masthead(`${periodLabel(days)} · ${projectLabel}`, width)];
    if (!report || error !== undefined) {
      if (error !== undefined) {
        lines.push({ text: '' }, { text: `× Could not load ${targetScope}`, tone: 'error' });
        for (const text of wrap(error, width).slice(0, height - 5)) lines.push({ text });
        lines.push({ text: '' }, report ? shortcuts('r retry', 'Esc back', 'q quit') : shortcuts('r retry', 'q quit'));
      } else lines.push({ text: '' }, { text: progress, tone: 'read' }, shortcuts('q quit', 'm motion'));
      return show(lines, width);
    }

    const menu = mode === 'period' || mode === 'project';
    const calendar = tab === 'a' && mode === 'list';
    const reading = mode === 'detail' || mode === 'trend' || mode === 'help' || calendar;
    const current = rows[selected];
    const activeQuery = searching ? search.value : query;
    const footer: Line[] = [];
    const roomy = height >= 20;
    if (roomy) lines.push({ text: '' });
    let count: number;
    if (menu) {
      count = mode === 'period' ? periods.length : report.projects.length + 1;
      lines.push({ text: `${mode === 'period' ? '◷ Select period' : '▱ Select project'}  ·  ${position + 1}/${count}`, tone: 'accent' });
      footer.push(shortcuts('↑↓ select', 'Enter apply', 'Esc cancel'));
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
      if (mode === 'help') lines.push({ text: '? Help · Sikill', tone: 'highlight' });
      else if (calendar) lines.push(nav(tab, width));
      else {
        const title = mode === 'trend' ? (width < 56 ? '↗ Trend' : '↗ Trend · unique sessions per day') : '◇ Details';
        lines.push({ text: `${title} · ${label(current)}`, tone: 'accent' });
      }
      if (roomy) lines.push({ text: '' });
      if (calendar && current) footer.push({ text: `▣ ${calendarDate}  [] day  Enter hours`, tone: 'read' });
      footer.push(width >= 52 ? shortcuts('↑↓ scroll', 'PgUp/PgDn', 'Home/End') : shortcuts('↑↓ scroll'));
      if (calendar) footer.push(width >= 48 ? shortcuts('←→ tabs', 'd period', 'p project', '? help', 'q quit') : shortcuts('←→ tabs', '? help', 'q quit'));
      else if (canTrend && mode !== 'help') footer.push(shortcuts(mode === 'trend' ? 't details' : 't trend', 'Esc back', 'q quit'));
      else footer.push(shortcuts('Esc back', 'q quit'));
    } else {
      count = rows.length;
      lines.push(nav(tab, width));
      if (roomy) lines.push({ text: '' });
      const { activity: a, warnings, incompleteSessions } = report;
      if (searching) {
        search.width = width - 9;
        footer.push({ text: '⌕ Search', tone: 'accent' }, shortcuts('Enter apply', 'Esc cancel'));
      } else {
        if (warnings || incompleteSessions) footer.push({
          text: width >= 64 ? `! Scan warnings: ${warnings} overall · Incomplete sessions: ${incompleteSessions} in view`
            : `! ${warnings} warnings · ${incompleteSessions} incomplete`,
          tone: 'warning',
        });
        if (width >= 56) {
          footer.push(shortcuts('↑↓ select', 'Enter details', '/ search', 'd period', 'p project'));
          footer.push(shortcuts('←→ tabs', 'r refresh', `m motion:${motion ? 'on' : 'off'}`, '? help', 'q quit'));
        } else {
          footer.push(shortcuts('↑↓ select', 'Enter details', '/ search'), shortcuts('←→ tabs', '? help', 'q quit'));
        }
      }
      if (tab === 'i' && !activeQuery) {
        const { tasks, observed, eligible } = report.coverage;
        const evidence = `◉ Evidence: ${observed}/${tasks} task${tasks === 1 ? '' : 's'}`;
        const scope = ` · ${eligible} eligible for comparison`;
        lines.push({ text: evidence + (width >= evidence.length + scope.length ? scope : ''), tone: 'highlight' });
      }
      if (tab === 'o' && !activeQuery) {
        lines.push(overviewSummary(report, width));
        const chartHeight = Math.min(13, Math.floor(height * 0.36), height - lines.length - footer.length - 6);
        if (a.total && chartHeight >= 5 && width >= 40) {
          if (chartWidth !== width || chart.length !== chartHeight) {
            chart = overviewChart(a, width, chartHeight);
            chartWidth = width;
          }
          lines.push(...chart);
          if (roomy) lines.push({ text: '' });
        }
      }
      const index = `${count ? selected + 1 : 0}/${count}`;
      lines.push(section(tab, activeQuery, index, width));
      if (count) lines.push({ text: `  ${rowText(width - 2, tab, names)}`, tone: 'muted' });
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
      const range = `${start + 1}–${start + page}/${count}`;
      footer[footer.length - 2] = width >= range.length + 32
        ? shortcuts(range, '↑↓ scroll', 'PgUp/PgDn', 'Home/End') : shortcuts(range, '↑↓ scroll');
    }
    for (let i = start; i < Math.min(count, start + page); i++) {
      if (reading) lines.push(document[i]);
      else {
        const text = mode === 'period' ? periodLabel(periods[i])
          : mode === 'project' ? (i ? fitIdentifier(names.project(report.projects[i - 1]), width - 4) : allProjects)
            : rowText(width - 2, tab, names, rows[i], i + 1);
        const chosen = i === (menu ? position : selected);
        const applied = mode === 'period' ? periods[i] === days : mode === 'project' && (i ? report.projects[i - 1] : null) === project;
        const marker = menu ? (applied ? '● ' : '○ ') : '';
        const item = rows[i];
        const review = !menu && 'review' in item && item.review;
        lines.push({ text: `${chosen ? '› ' : '  '}${marker}${text}`, tone: chosen ? 'selected' : applied ? 'read' : review ? 'warning' : undefined });
      }
    }
    if (!count) {
      const text = reading ? 'No daily data yet.' : activeQuery
        ? searching ? 'No matches. Try another search.' : 'No matches. Press Esc to clear the search.'
        : emptyMessage(report, tab);
      for (const part of wrap(`○ ${text}`, width).slice(0, page)) lines.push({ text: part, tone: 'muted' });
    }
    while (lines.length < height - footer.length) lines.push({ text: '' });
    show(lines.concat(footer), width);
  }

  async function load(refresh: boolean, nextDays: Days, nextProject: string | null) {
    loading = true;
    error = undefined;
    requestedDays = nextDays;
    requestedProject = nextProject;
    targetScope = `${periodLabel(nextDays)} · ${nextProject === null ? allProjects : names.project(nextProject)}`;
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
      names = displayNames(report);
      list = items(report, tab);
      filter(query, refresh ? rows[selected] : undefined);
      documentWidth = 0;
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
      list = items(report, tab);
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
