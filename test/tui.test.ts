import { expect, test } from 'bun:test';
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
  expect(await ui.frame('ESCAPE', 'a')).toContain('[a Stats]');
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
