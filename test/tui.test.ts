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
  const overview = await ui.waitForFrame(text => text.includes('Ranking · unique sessions'));
  expect(overview).toContain('1 session · 2 skills · 3 loads');
  expect(overview).toContain('audit');
  expect(overview).toContain('motion:off');
  expect(await ui.frame('m')).toContain('motion:on');
  expect(await ui.frame('t')).toContain('Trend · unique sessions');
  expect(await ui.frame('ESCAPE', '8', 'RETURN')).toContain('peak 2');
  expect(await ui.frame('END')).toContain('audit · global');
  expect(await ui.frame('ESCAPE', '9')).toContain('proyek-a');
  expect(await ui.frame('RETURN')).toContain('qdpro · lokal');
  expect(await ui.frame('ESCAPE', 's', 'RETURN')).toContain('Session ID: sesi-a');
  expect(await ui.frame('ESCAPE', 'a')).toContain('▦ a Stats');
  expect(await ui.frame('[', 'RETURN')).toContain('Details · 2026-05-14');
  expect(await ui.frame('ESCAPE')).toContain('▣ 2026-05-14');
  expect(await ui.frame('4')).toContain('Not enough evidence');
  expect(await ui.frame('?')).toContain('Help · Sikill');
  expect(await ui.frame('ESCAPE', 'o', 'd', 'HOME', 'RETURN')).toContain('7 days');
  expect(await ui.frame('p', 'END', 'RETURN')).toContain('7 days · proyek-a');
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
  const impact = await ui.frame('i');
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
  expect(await ui.frame('7', 'RETURN')).toContain('Full set of skills loaded in one task.');
  expect(await ui.frame('ESCAPE', '5', 'RETURN')).toContain('This pair also counts');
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
  expect(await ui.frame('i')).not.toContain('#012345');
  expect(await ui.frame('RETURN')).toContain(source);
  for (const tab of ['9', 's', 'p']) {
    const frame = await ui.frame('ESCAPE', tab);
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
  expect(filtered).toContain('1 session · 1 skill · 1 load');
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
  const unused = await ui.frame('3');
  expect(unused).toContain('1/1');
  expect(unused).toMatch(/1\s+lint/);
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
  expect(busy).toContain('Loading');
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
