import { expect, test } from 'bun:test';
import '../src/libc';
import { createTestRenderer } from '@opentui/core/testing';
import { runTui } from '../src/tui';
import { buildReport } from '../src/report';
import type { GetReport, Snapshot } from '../src/model';

const at = new Date(2026, 4, 15, 14, 30).getTime();
const data: Snapshot = {
  inventory: [], warnings: 2, sessions: [{
    project: 'proyek-a', id: 'sesi-a', subagent: false, durationMs: null, cost: null, incomplete: false,
    tasks: [], loads: [
      { name: 'audit', source: 'global', at, via: 'command' },
      { name: 'audit', source: 'global', at, via: 'read' },
      { name: 'qdpro', source: 'lokal', at: at - 86_400_000, via: 'read' },
    ],
  }]
};
const getReport: GetReport = async (days, project) => buildReport(data, days, project, at);

async function terminal(get: GetReport = getReport, motion = false) {
  const ui = await createTestRenderer({ width: 100, height: 28, kittyKeyboard: true });
  const closed = runTui(get, { renderer: ui.renderer, motion });
  return {
    ...ui, closed,
    async frame(...keys: string[]) {
      for (const key of keys) ui.mockInput.pressKey(key === 'ESCAPE' ? '\x1b[27u' : key);
      await ui.flush();
      return ui.captureCharFrame();
    },
    async [Symbol.asyncDispose]() { await ui.dispose(); await closed; },
  };
}

test('navigate the overview, local hours, sessions, projects, trends and help', async () => {
  await using ui = await terminal();
  const overview = await ui.waitForFrame(text => text.includes('Top 5 · unique sessions'));
  expect(overview).toMatch(/1 session.*2 skills.*3 loads.*2 active days/);
  expect(overview).toContain('audit');
  expect(overview).toContain('motion:off');
  expect(await ui.frame('m')).toContain('motion:on');
  expect(await ui.frame('t')).toContain('Trend · unique sessions');
  expect(await ui.frame('ESCAPE', '4', 'RETURN')).toContain('peak 2');
  expect(await ui.frame('END')).toContain('audit · global');
  expect(await ui.frame('ESCAPE', 'TAB')).toContain('proyek-a');
  expect(await ui.frame('RETURN')).toContain('qdpro · lokal');
  expect(await ui.frame('ESCAPE', 'TAB', 'RETURN')).toContain('Session ID: sesi-a');
  expect(await ui.frame('ESCAPE', 'ARROW_RIGHT')).toContain('[Pairs]');
  expect(await ui.frame('ARROW_LEFT')).toContain('[Daily]');
  expect(await ui.frame('ARROW_DOWN', 'RETURN')).toContain('Details · 2026-05-14');
  expect(await ui.frame('ESCAPE')).toContain('› 2026-05-14');
  expect(await ui.frame('3', 'f')).toContain('Not enough evidence');
  expect(await ui.frame('?')).toContain('Help · Sikill');
  expect(await ui.frame('ESCAPE', '1', 'd', 'HOME', 'RETURN')).toContain('7 days');
  expect(await ui.frame('p', 'END', 'RETURN')).toContain('7 days · proyek-a');
});

test('Daily keeps empty hours and days aligned with local time across a resize', async () => {
  await using ui = await terminal();
  await ui.waitForFrame(text => text.includes('audit'));
  ui.resize(80, 24);
  const daily = await ui.frame('4');
  expect(daily).toMatch(/2026-05-15\s+·{14}█·{9}\s+1\s+1\s+1\s+0\s+2\s+14:00/);
  expect(daily).toMatch(/2026-05-13\s+·{24}\s+0\s+0\s+0\s+0\s+0\s+—/);
  await ui.frame('ARROW_DOWN');
  ui.resize(36, 11);
  expect(await ui.frame()).toMatch(/› 2026-05-14\s+1\s+1\s+14:00/);
});

test('Impact counts unique tasks, shows pair evidence and follows the selected period', async () => {
  const sample: Snapshot = {
    ...data, sessions: [{
      ...data.sessions[0], loads: [...data.sessions[0].loads, { name: 'lama', source: 'lokal', via: 'read', at: at - 15 * 86_400_000 }],
      tasks: [
        { at, firstLoad: 0, loadCount: 3, model: 'm', kind: 'review', outcomes: { tests: false, testCommand: false } },
        { at: at - 15 * 86_400_000, firstLoad: 3, loadCount: 1, model: 'm', kind: 'review', outcomes: {} },
      ],
    }]
  };
  await using ui = await terminal(async (days, project) => buildReport(sample, days, project, at));
  await ui.waitForFrame(text => text.includes('audit'));
  const impact = await ui.frame('3');
  expect(impact).toContain('Evidence: 1/2 tasks');
  expect(impact).toContain('lama');
  expect(await ui.frame('RETURN')).toContain('Details · audit');
  expect(await ui.frame('ESCAPE', 'd', 'HOME', 'RETURN')).toContain('Evidence: 1/1 task ·');
  ui.resize(36, 11);
  const narrow = await ui.frame();
  expect(narrow).toContain('audit');
  expect(narrow).not.toContain('lama');
  expect(narrow).toContain('q quit');
  ui.resize(80, 24);
  expect(await ui.frame('5', 'f')).toContain('requires 10 main sessions');
  expect(await ui.frame('TAB', 'RETURN')).toContain('Full set of skills loaded in one task.');
  expect(await ui.frame('ESCAPE', 'TAB', 'RETURN')).toContain('This pair also counts');
});

test('project filters use full IDs while lists hide unambiguous project and source hashes', async () => {
  const project = 'demo#01234567';
  const source = '.agents#0123456789';
  const sample: Snapshot = {
    ...data, sessions: [{
      ...data.sessions[0], project, loads: [{ name: 'audit', source, at, via: 'read' }],
    }]
  };
  await using ui = await terminal(async (days, selected) => buildReport(sample, days, selected, at));
  const overview = await ui.waitForFrame(text => text.includes('audit'));
  expect(overview).toContain('.agents');
  expect(overview).not.toContain('#012345');
  expect(await ui.frame('3')).not.toContain('#012345');
  expect(await ui.frame('RETURN')).toContain(source);
  await ui.frame('ESCAPE', '4');
  for (const key of ['TAB', 'TAB', 'p']) {
    const frame = await ui.frame(key);
    expect(frame).toContain('demo');
    expect(frame).not.toContain('#012345');
  }
  const filtered = await ui.frame('END', 'RETURN');
  expect(filtered).toContain('30 days · demo');
  expect(filtered).toContain('audit');
  expect(filtered).not.toContain('#012345');
  expect(await ui.frame('RETURN')).toContain(project);
});

test('same-name projects and skills stay distinguishable and independently selectable', async () => {
  const sample: Snapshot = {
    ...data, sessions: ['a', 'b'].map(letter => ({
      ...data.sessions[0], id: letter, project: `demo#${letter.repeat(8)}`,
      loads: [{ name: 'audit', source: `.omp#${letter.repeat(10)}`, at, via: 'read' }],
    }))
  };
  await using ui = await terminal(async (days, selected) => buildReport(sample, days, selected, at));
  const overview = await ui.waitForFrame(text => text.includes('audit'));
  expect(overview).toContain('.omp#aaaaaaaaaa');
  expect(overview).toContain('.omp#bbbbbbbbbb');
  const menu = await ui.frame('p');
  expect(menu).toContain('demo#aaaaaaaa');
  expect(menu).toContain('demo#bbbbbbbb');
  const filtered = await ui.frame('END', 'RETURN');
  expect(filtered).toContain('30 days · demo#bbbbbbbb');
  expect(filtered).toMatch(/1 session.*1 skill.*1 load.*1 active day/);
  expect(filtered).not.toContain('.omp#');
  expect(await ui.frame('RETURN')).toContain('.omp#bbbbbbbbbb');
});

test('Unobserved counts names once and excludes loads from any source or subagent in scope', async () => {
  const sample: Snapshot = {
    warnings: 0,
    inventory: ['audit', 'build', 'docs', 'lint'].flatMap(name =>
      ['.omp', '.agents'].map(provider => ({ name, source: `${provider}#${name}`, project: null }))),
    sessions: [
      { ...data.sessions[0], loads: [{ name: 'audit', source: '.omp#audit', at, via: 'read' }] },
      { ...data.sessions[0], id: 'sub', subagent: true, loads: [{ name: 'build', source: '?', at, via: 'read' }] },
      { ...data.sessions[0], id: 'old', loads: [{ name: 'docs', source: '?', at: at - 15 * 86_400_000, via: 'read' }] },
    ],
  };
  await using ui = await terminal(async (days, selected) => buildReport(sample, days, selected, at));
  await ui.waitForFrame(text => text.includes('audit'));
  expect(await ui.frame()).toContain('Unobserved: 1');
  expect(await ui.frame('2', 'TAB', 'RETURN')).toContain('Subagent sessions: 1');
  const unused = await ui.frame('ESCAPE', 'TAB');
  expect(unused).toContain('1/1');
  expect(unused).toMatch(/1\s+lint/);
  expect(unused).toMatch(/lint\s+2\s*$/m);
  expect(unused).not.toMatch(/audit|build|docs|Source|\.omp|\.agents/);
  const week = await ui.frame('d', 'HOME', 'RETURN');
  expect(week).toContain('1/2');
  expect(week).toMatch(/1\s+docs/);
  expect(week).toMatch(/2\s+lint/);
  await ui.frame('/');
  await ui.mockInput.typeText('lint');
  expect(await ui.frame('RETURN')).toContain('1/1');
  const detail = await ui.frame('RETURN');
  expect(detail).toContain('.omp#lint');
  expect(detail).toContain('.agents#lint');
});

test('Overview limits the ranking, not totals or the searchable Skills list', async () => {
  const sample: Snapshot = {
    ...data, sessions: [{
      ...data.sessions[0], durationMs: 65000, cost: 1.5,
      loads: ['a', 'b', 'c', 'd', 'e', 'z-last'].map(name => ({ name, source: name, at, via: 'read' })),
    }],
  };
  await using ui = await terminal(async (days, project) => buildReport(sample, days, project, at));
  ui.resize(80, 24);
  const overview = await ui.waitForFrame(text => text.includes('6 skills'));
  expect(overview).toContain('0h 1m 5s · Estimated cost: USD 1.50');
  expect(overview).toContain('1/5');
  expect(overview).toContain('1 day/bar');
  expect(overview).toMatch(/5\s+e\s+/);
  expect(overview).not.toContain('z-last');
  expect(await ui.frame('2', 'END')).toContain('6/6');
  await ui.frame('/');
  await ui.mockInput.typeText('z-last');
  expect(await ui.frame('RETURN', 'RETURN')).toContain('Details · z-last');
});

test('an empty Overview offers scope changes instead of navigation for missing rows', async () => {
  await using ui = await terminal(async (days, project) => buildReport({ ...data, sessions: [] }, days, project, at));
  await ui.waitForFrame(text => text.includes('No skill loads'));
  for (const [width, height] of [[80, 24], [36, 11]]) {
    ui.resize(width, height);
    const empty = await ui.frame();
    expect(empty).toContain('No skill loads');
    expect(empty).toContain('d period');
    expect(empty).toContain('p project');
    expect(empty).not.toContain('0/0');
    expect(empty).not.toMatch(/Enter details|Load sources/);
    expect(await ui.frame('d')).toContain('Select period');
    expect(await ui.frame('ESCAPE')).toContain('No activity');
  }
});

test('weekly trends count unique sessions, preserve gaps and yield to selection on resize', async () => {
  const sample: Snapshot = {
    ...data, sessions: [
      data.sessions[0],
      {
        ...data.sessions[0], id: 'second', loads: [
          { name: 'audit', source: 'global', at, via: 'read' },
          { name: 'audit', source: 'global', at: at - 2 * 86_400_000, via: 'read' },
        ]
      },
    ],
  };
  await using ui = await terminal(async (days, project) => buildReport(sample, days, project, at));
  ui.resize(80, 24);
  const overview = await ui.waitForFrame(text => text.includes('audit'));
  expect(overview).toMatch(/audit.*····▄·█/);
  expect(overview).toMatch(/qdpro.*·····█·/);
  expect(overview).toContain('3 active days');
  expect(overview).toMatch(/█ Reads +4/);
  expect(overview).toMatch(/▓ Commands +1/);
  expect(overview).toContain('14:00');
  await ui.frame('ARROW_DOWN');
  ui.resize(36, 11);
  const narrow = await ui.frame();
  expect(narrow).not.toContain('Last 7d');
  expect(narrow).not.toContain('Load sources');
  expect(narrow).toContain('2 sessions · 2 skills · 5 loads');
  expect(narrow).toContain('30 days · All projects');
  expect(narrow).toMatch(/›.*qdpro\s+1\s*$/m);
  expect(narrow).toContain('q quit');
  ui.resize(120, 24);
  expect(await ui.frame('2')).toMatch(/audit.*· · · · ▄ · █/);
  expect(await ui.frame('d', 'END', 'RETURN')).not.toContain('Last 7d');
});

test('nested views wrap in both directions, keep the active selection and expose filters at both sizes', async () => {
  const sample: Snapshot = {
    ...data, sessions: Array.from({ length: 10 }, (_, i) => {
      const names = i === 0 ? ['base', 'one', 'two'] : ['base'];
      return {
        ...data.sessions[0], id: `s${i}`,
        loads: names.map(name => ({ name, source: name, at, via: 'read' as const })),
        tasks: [{ at, firstLoad: 0, loadCount: names.length, kind: 'review', model: 'm', outcomes: {} }],
      };
    }),
  };
  await using ui = await terminal(async (days, project) => buildReport(sample, days, project, at));
  await ui.waitForFrame(text => text.includes('base'));
  for (const [width, height] of [[80, 24], [36, 11]]) {
    ui.resize(width, height);
    expect(await ui.frame('1', 'ARROW_LEFT')).toContain('1/3');
    const specific = await ui.frame('f');
    expect(specific).toContain('one + two');
    expect(specific).not.toContain('base');
    expect(specific).toContain('1/1');
    expect(specific).toContain('q quit');
    expect(await ui.frame('r')).toContain('1/1');
    expect(await ui.frame('TAB')).toContain('[Combinations]');
    ui.mockInput.pressTab({ shift: true });
    expect(await ui.frame()).toContain('1/3');
    expect(await ui.frame('ARROW_RIGHT')).toContain('Top 5');
    expect(await ui.frame('2', 'ARROW_DOWN')).toContain('2/3');
    expect(await ui.frame('RETURN')).toContain('Details · one');
    expect(await ui.frame('ESCAPE')).toContain('2/3');
    ui.mockInput.pressTab({ shift: true });
    expect(await ui.frame()).toContain('[Unobserved]');
    expect(await ui.frame('TAB')).toContain('[Main]');
    expect(await ui.frame('4', 'TAB')).toContain('[Projects]');
    expect(await ui.frame('TAB')).toContain('[Sessions]');
    expect(await ui.frame('TAB')).toContain('[Daily]');
  }
});

test('Patterns distinguishes same-name members and shows zero observed tasks separately from missing evidence', async () => {
  const sample: Snapshot = {
    ...data, sessions: ['a', 'b'].map(letter => ({
      ...data.sessions[0], id: letter,
      loads: [
        { name: 'audit', source: `.omp#${letter.repeat(10)}`, at, via: 'read' },
        { name: 'test', source: 'global', at, via: 'command' },
      ],
      tasks: [{ at, firstLoad: 0, loadCount: 2, kind: 'review', model: 'm', outcomes: {} }],
    })),
  };
  await using ui = await terminal(async (days, project) => buildReport(sample, days, project, at));
  await ui.waitForFrame(text => text.includes('audit'));
  ui.resize(80, 24);
  for (const key of ['5', 'TAB']) {
    const frame = await ui.frame(key);
    expect(frame).toMatch(/audit:\.omp#aaaaaaaaaa \+ test\s+─+\s+0\s+1\s+1/);
    expect(frame).toContain('audit:.omp#bbbbbbbbbb + test');
    expect(frame).toContain('0 observed  1 unknown');
  }
});

test('Needs review filters Impact without changing report coverage or losing task evidence', async () => {
  const sample: Snapshot = {
    ...data, sessions: Array.from({ length: 20 }, (_, i) => {
      const names = i < 10 ? ['base', 'extra'] : ['base'];
      return {
        ...data.sessions[0], id: `case${i}`,
        loads: names.map(name => ({ name, source: name, at, via: 'read' as const })),
        tasks: [{ at, firstLoad: 0, loadCount: names.length, kind: 'review', model: 'm', outcomes: { tests: i < 10 } }],
      };
    }),
  };
  await using ui = await terminal(async (days, project) => buildReport(sample, days, project, at));
  await ui.waitForFrame(text => text.includes('extra'));
  expect(await ui.frame()).toContain('Needs review: 1');
  for (const [width, height] of [[80, 24], [36, 11]]) {
    ui.resize(width, height);
    const filtered = await ui.frame('3', 'f');
    expect(filtered).toContain('Needs review: on');
    expect(filtered).toContain('20/20');
    expect(filtered).toContain('extra');
    expect(filtered).not.toContain('base');
    expect(await ui.frame('RETURN')).toContain('! Review');
    expect(await ui.frame('ESCAPE', 'f')).toContain('base');
  }
});

test('Help distinguishes usage mirrors from loaded skills at both terminal sizes', async () => {
  const sample: Snapshot = {
    ...data, agents: [
      { id: 'warp', name: 'Warp', files: 1, sessions: 0, loads: 0, warnings: 0, status: 'usage-only' },
      { id: 'pi', name: 'Pi', files: 1, sessions: 1, loads: 3, warnings: 0, status: 'observed' },
    ]
  };
  await using ui = await terminal(async (days, project) => buildReport(sample, days, project, at));
  await ui.waitForFrame(text => text.includes('audit'));
  for (const [width, height] of [[80, 24], [36, 11]]) {
    ui.resize(width, height);
    const help = await ui.frame('?', 'END');
    expect(help).toContain('warp · usage only');
    expect(help).toContain('pi · 3 loads');
    expect(await ui.frame('ESCAPE')).toContain('audit');
  }
});

test('the applied period stays distinct from the cursor on a narrow terminal', async () => {
  await using ui = await terminal();
  await ui.waitForFrame(text => text.includes('audit'));
  ui.resize(36, 11);
  const menu = await ui.frame('d', 'HOME');
  expect(menu).toContain('› ○ 7 days');
  expect(menu).toContain('● 30 days');
  expect(menu).toContain('Esc cancel');
  expect(await ui.frame('RETURN')).toContain('7 days · All projects');
  const applied = await ui.frame('d');
  expect(applied).toContain('› ● 7 days');
  expect(applied).toContain('○ 30 days');
});

test('search keeps keyboard shortcuts isolated during terminal resizing', async () => {
  await using ui = await terminal();
  await ui.waitForFrame(text => text.includes('audit'));
  ui.resize(36, 11);
  const narrow = await ui.frame();
  expect(narrow).toContain('Sessions');
  expect(narrow).toContain('q quit');
  await ui.frame('/');
  await ui.mockInput.typeText('qdp');
  ui.resize(31, 10);
  const tiny = await ui.frame();
  expect(tiny).toContain('Esc cancel search');
  expect(tiny).not.toContain('qdp');
  ui.resize(60, 12);
  expect(await ui.frame()).toContain('qdp');
  const found = await ui.frame('RETURN');
  expect(found).toContain('qdpro');
  expect(found).not.toContain('audit');
  expect(await ui.frame('ESCAPE')).toContain('audit');
});

test('reopening and cancelling search restores the applied text and gives navigation its keys back', async () => {
  await using ui = await terminal();
  await ui.waitForFrame(text => text.includes('audit'));
  await ui.frame('2', '/');
  await ui.mockInput.typeText('qd');
  expect(await ui.frame('RETURN')).not.toContain('audit');
  await ui.frame('/');
  await ui.mockInput.typeText('3f');
  const editing = await ui.frame();
  expect(editing).toContain('qd3f');
  expect(editing).toContain('No matches');
  const applied = await ui.frame('ESCAPE');
  expect(applied).toContain('qdpro');
  expect(applied).not.toContain('audit');
  expect(await ui.frame('ESCAPE', '3', 'f')).toContain('Needs review: on');
});

test('pending scans keep scope and controls visible when motion changes or the terminal shrinks', async () => {
  const gate = Promise.withResolvers<void>();
  await using ui = await terminal(async (...args) => {
    await gate.promise;
    return getReport(...args);
  });
  try {
    ui.resize(36, 11);
    const paused = await ui.frame();
    expect(paused).toContain('30 days · All projects');
    expect(paused).toContain('q quit');
    expect(paused).not.toMatch(/[█▁]{20}/);
    expect(await ui.frame('m')).toMatch(/[█▁]{20}/);
    ui.resize(35, 10);
    expect(await ui.frame()).toContain('Resize to 36×11');
    ui.resize(80, 24);
    expect(await ui.frame()).toMatch(/[█▁]{20}/);
    expect(await ui.frame('m')).not.toMatch(/[█▁]{20}/);
  } finally {
    gate.resolve();
  }
  const ready = await ui.waitForFrame(text => text.includes('Top 5'));
  expect(ready).not.toContain('Loading');
  expect(ready).toContain('motion:off');
});

test('quitting cancels the pending scan', async () => {
  let stopped = false;
  await using ui = await terminal(async (_days, _project, _refresh, signal) => {
    const { promise, reject } = Promise.withResolvers<never>();
    signal!.addEventListener('abort', () => { stopped = true; reject(signal!.reason); }, { once: true });
    return promise;
  }, true);
  expect(await ui.frame()).toContain('Loading');
  ui.mockInput.pressKey('q');
  await ui.closed;
  expect(stopped).toBe(true);
});

test('refresh retains data and retries a failed period change with the same target', async () => {
  const gate = Promise.withResolvers<void>();
  let calls = 0;
  await using ui = await terminal(async (...args) => {
    ++calls;
    if (calls === 2) await gate.promise;
    if (calls === 3) throw new Error('Permission denied');
    return getReport(...args);
  }, true);
  await ui.waitForFrame(text => text.includes('audit'));
  const busy = await ui.frame('ARROW_DOWN', 'r');
  gate.resolve();
  expect(busy).toContain('Loading 30 days · All projects');
  expect(busy).toMatch(/[█▁]{20}/);
  expect(busy).toContain('q quit');
  expect(busy).toContain('audit');
  await ui.waitForFrame(text => !text.includes('Loading'));
  expect(await ui.frame('RETURN')).toContain('Details · qdpro');
  const failed = await ui.frame('ESCAPE', 'd', 'HOME', 'RETURN');
  expect(failed).toContain('Could not load 7 days');
  expect(failed).toContain('30 days · All projects');
  await ui.frame('r');
  await ui.waitForFrame(text => text.includes('7 days · All projects') && text.includes('audit'));
  expect(calls).toBe(4);
});
