import { expect, test } from 'bun:test';
import '../src/libc';
import { createTestRenderer, ManualClock } from '@opentui/core/testing';
import { runTui } from '../src/tui';
import { buildReport } from '../src/report';
import { scanIssues } from '../src/diagnostics';
import { Inspection } from '../src/inspect';
import { join, resolve } from 'node:path';
import type { GetReport, Snapshot } from '../src/model';

const at = new Date(2026, 4, 15, 14, 30).getTime();
const data: Snapshot = {
  inventory: [], warnings: 2, diagnostics: [
    { agent: 'omp', code: 'invalid-header', count: 1, ...scanIssues['invalid-header'] },
    { agent: null, code: 'skill-yaml', count: 1, ...scanIssues['skill-yaml'] },
  ], sessions: [{
    project: 'proyek-a', id: 'sesi-a', subagent: false, durationMs: null, cost: null, incomplete: false,
    tasks: [], loads: [
      { name: 'audit', source: 'global', at, via: 'command' },
      { name: 'audit', source: 'global', at, via: 'read' },
      { name: 'qdpro', source: 'lokal', at: at - 86_400_000, via: 'read' },
    ],
  }]
};
const getReport: GetReport = async (days, project) => buildReport(data, days, project, at);

async function terminal(get: GetReport = getReport, motion = false, inspection?: Inspection) {
  const ui = await createTestRenderer({ width: 100, height: 28, kittyKeyboard: true });
  const closed = runTui(get, { renderer: ui.renderer, motion, inspection });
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
  const overview = await ui.waitForFrame(text => text.includes('Top 15 · unique sessions'));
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

test('long details resolve the total at End and calendar pages keep their exact range', async () => {
  const sample = {
    ...data, sessions: Array.from({ length: 230 }, (_, i) => ({ ...data.sessions[0], id: `ref-${i}` })),
  };
  await using ui = await terminal(async (days, project) => buildReport(sample, days, project, at));
  await ui.waitForFrame(text => text.includes('audit'));
  for (const [width, height, page] of [[80, 24, 18], [36, 11, 7]]) {
    ui.resize(width, height);
    const first = await ui.frame('2', 'RETURN');
    expect(first).toContain(`1–${page}/…`);
    expect(first).not.toContain('ref-229');
    expect(await ui.frame('\x1b[6~')).toContain(`${page + 1}–${2 * page}/…`);
    expect(await ui.frame('\x1b[5~')).toBe(first);
    const last = await ui.frame('END');
    expect(last).toContain('ref-229');
    expect(last).toMatch(/\d+–(\d+)\/\1\s/);
    const home = await ui.frame('HOME');
    expect(home).toContain('Main sessions: 230');
    expect(home).not.toContain('/…');
    expect(await ui.frame('t')).toContain(`1–${page}/30`);
    expect(await ui.frame('END')).toContain(`${31 - page}–30/30`);
    expect(await ui.frame('HOME')).toContain('2026-05-15');
    expect(await ui.frame('ESCAPE')).toMatch(/›.*audit\s/);
  }
});

test('editing a session search restores excluded rows and refresh replaces the index', async () => {
  let suffix = 'AA';
  await using ui = await terminal(async (days, project) => buildReport({
    ...data, sessions: ['alpha', 'beta'].map(id => ({
      ...data.sessions[0], id, project: `demo#${id === 'alpha' ? '111111' : '222222'}${suffix}`,
    })),
  }, days, project, at));
  await ui.waitForFrame(text => text.includes('audit'));
  await ui.frame('4', 'TAB', 'TAB', '/');
  await ui.mockInput.typeText('11aa');
  expect(await ui.frame()).toContain('1/1');
  expect(await ui.frame('x')).toContain('No matches');
  expect(await ui.frame('BACKSPACE', 'RETURN', 'RETURN')).toContain('Session ID: alpha');
  suffix = 'BB';
  expect(await ui.frame('ESCAPE', 'r')).toContain('No matches');
  await ui.frame('ESCAPE', '/');
  await ui.mockInput.typeText('22bb');
  expect(await ui.frame('RETURN', 'RETURN')).toContain('Session ID: beta');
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

test('project filters use full IDs while lists hide skill sources and unambiguous project hashes', async () => {
  const project = 'demo#01234567';
  const source = '.agents#0123456789';
  const sample: Snapshot = {
    ...data, sessions: [{
      ...data.sessions[0], project, loads: [{ name: 'audit', source, at, via: 'read' }],
    }]
  };
  await using ui = await terminal(async (days, selected) => buildReport(sample, days, selected, at));
  const overview = await ui.waitForFrame(text => text.includes('audit'));
  expect(overview).not.toMatch(/\.agents|#012345/);
  expect(await ui.frame('3')).not.toMatch(/\.agents|#012345/);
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

test('same-name projects filter the merged skill and its sources independently', async () => {
  const sample: Snapshot = {
    ...data, sessions: ['a', 'b'].map(letter => ({
      ...data.sessions[0], id: letter, project: `demo#${letter.repeat(8)}`,
      loads: [{ name: 'audit', source: `.omp#${letter.repeat(10)}`, at, via: 'read' }],
    }))
  };
  await using ui = await terminal(async (days, selected) => buildReport(sample, days, selected, at));
  const overview = await ui.waitForFrame(text => text.includes('audit'));
  expect(overview).toMatch(/2 sessions.*1 skill.*2 loads/);
  expect(overview).not.toContain('.omp');
  const details = await ui.frame('RETURN');
  expect(details).toContain('.omp#aaaaaaaaaa');
  expect(details).toContain('.omp#bbbbbbbbbb');
  const menu = await ui.frame('ESCAPE', 'p');
  expect(menu).toContain('demo#aaaaaaaa');
  expect(menu).toContain('demo#bbbbbbbb');
  const filtered = await ui.frame('END', 'RETURN');
  expect(filtered).toContain('30 days · demo#bbbbbbbb');
  expect(filtered).toMatch(/1 session.*1 skill.*1 load.*1 active day/);
  expect(filtered).not.toContain('.omp#');
  const selected = await ui.frame('RETURN');
  expect(selected).toContain('.omp#bbbbbbbbbb');
  expect(selected).not.toContain('.omp#aaaaaaaaaa');
});

test('Main, Subagents and Impact list one row per name and show every source in details only', async () => {
  const sources = ['.omp#1234567890', '.omp#1234567891', '.agents#1234567892', '?'];
  const sample: Snapshot = {
    ...data, warnings: 0, diagnostics: [], sessions: [false, true].flatMap(subagent =>
      [...sources, subagent ? '.agents#1234567893' : '.omp#1234567894'].map((source, i) => ({
        ...data.sessions[0], subagent, id: `${subagent}-${i}`,
        loads: [{ name: i < sources.length ? 'go' : 'solo', source, at, via: 'read' as const }],
      }))),
  };
  const report = buildReport(sample, 30, null, at);
  await using ui = await terminal(async () => report);
  await ui.waitForFrame(text => text.includes('solo'));
  for (const [width, height] of [[80, 24], [36, 11]]) {
    ui.resize(width, height);
    for (const key of ['2', 'TAB', '3']) {
      const frame = await ui.frame(key);
      expect(frame).toContain('1/2');
      expect(frame).toMatch(/›.*go\s/);
      expect(frame).not.toMatch(/\.omp|\.agents|\[\d+\]|Source/);
      const detail = await ui.frame('RETURN') + await ui.frame('ARROW_DOWN');
      for (const id of sources) expect(detail).toContain(id === '?' ? 'Unknown' : id);
      expect(await ui.frame('ESCAPE')).toBe(frame);
      const next = await ui.frame('ARROW_DOWN');
      expect(next).toMatch(/›.*solo\s/);
      expect(await ui.frame('RETURN')).toContain(key === 'TAB' ? '.agents#1234567893' : '.omp#1234567894');
      expect(await ui.frame('ESCAPE')).toBe(next);
    }
  }
});

test('Impact filters the merged name and shows which installation triggered review', async () => {
  const sources = ['.omp#abcdef1234', '.omp#abcdef1235'];
  const sample: Snapshot = {
    ...data, sessions: Array.from({ length: 31 }, (_, i) => {
      const loaded = i < 21;
      const review = loaded && i >= 11;
      return {
        ...data.sessions[0], id: `case${i}`,
        loads: loaded ? [{ name: 'go', source: sources[Number(review)], at, via: 'read' as const }] : [],
        tasks: [{ at, firstLoad: loaded ? 0 : null, loadCount: Number(loaded), model: 'm', kind: 'review', outcomes: { tests: review } }],
      };
    }),
  };
  await using ui = await terminal(async (days, project) => buildReport(sample, days, project, at));
  await ui.waitForFrame(text => text.includes('go'));
  ui.resize(36, 11);
  expect(await ui.frame('3')).toMatch(/› go\s+21\/21\s+100%\s+! Review/);
  expect(await ui.frame('f')).toContain('› go');
  ui.resize(80, 24);
  expect(await ui.frame()).toContain('› go');
  const detail = await ui.frame('RETURN');
  expect(detail).toContain(`Source: ${sources[1]}`);
  expect(detail).toMatch(/\.omp#abcdef1235\s+10\/10 · Review/);
  expect(detail).toMatch(/\.omp#abcdef1234\s+11\/11 · Keep for now/);
  expect(await ui.frame('ESCAPE', 'f')).toMatch(/› go.*21\/21/);
});

test('Unobserved counts names once and excludes loads from any source or subagent in scope', async () => {
  const sample: Snapshot = {
    warnings: 0, diagnostics: [],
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
      loads: [...'abcdefghijklmno', 'z-last'].map(name => ({ name, source: name, at, via: 'read' })),
    }],
  };
  await using ui = await terminal(async (days, project) => buildReport(sample, days, project, at));
  ui.resize(80, 24);
  const overview = await ui.waitForFrame(text => text.includes('16 skills'));
  expect(overview).not.toMatch(/Full main sessions|Estimated cost|USD 1\.50/);
  expect(overview).toContain('1/15');
  expect(overview).toContain('1 day/bar');
  for (const [width, height] of [[80, 24], [36, 11]]) {
    ui.resize(width, height);
    const last = await ui.frame('HOME', 'END');
    expect(last).toContain('15/15');
    expect(last).toMatch(/›\s+15\s+o\s+/);
    expect(last).not.toContain('z-last');
    expect(last).toContain('q quit');
  }
  ui.resize(120, 40);
  const full = await ui.frame('HOME');
  expect(full).toMatch(/›\s+1\s+a\s+/);
  expect(full).toMatch(/15\s+o\s+/);
  expect(full).not.toMatch(/Full main sessions|Estimated cost|z-last/);
  expect(await ui.frame('2', 'END')).toContain('16/16');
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
    expect(await ui.frame('ARROW_RIGHT')).toContain('Top 15');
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

test('Patterns merges identical names and reveals all contributing sources in details', async () => {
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
  for (const [width, height] of [[80, 24], [36, 11]]) {
    ui.resize(width, height);
    for (const key of ['5', 'TAB']) {
      const frame = await ui.frame(key);
      expect(frame.match(/audit \+ test/g)).toHaveLength(1);
      expect(frame).not.toMatch(/\.omp|global|#[ab]{10}|\[\d+\]/);
      if (width === 80) {
        expect(frame).toMatch(/audit \+ test\s+─+\s+0\s+2\s+2/);
        expect(frame).toContain('0 observed  2 unknown');
      } else expect(frame).toMatch(/audit \+ test\s+2\s+2/);
      const detail = await ui.frame('RETURN', 'END', 'ARROW_UP', 'ARROW_UP', 'ARROW_UP');
      expect(detail).toContain('audit · .omp#aaaaaaaaaa');
      expect(detail).toContain('.omp#bbbbbbbbbb');
      expect(detail).toContain('test · global');
      expect(await ui.frame('ESCAPE')).toBe(frame);
    }
  }
});

test('Pairs excludes routine names across sources without merging different full sets', async () => {
  const sample: Snapshot = {
    ...data, warnings: 0, diagnostics: [], sessions: Array.from({ length: 10 }, (_, i) => {
      const names = i === 0 ? ['audit', 'test'] : i === 1 ? ['audit', 'test', 'lint'] : ['audit'];
      return {
        ...data.sessions[0], id: `case-${i}`,
        loads: names.map(name => ({ name, source: name === 'audit' && i % 2 === 0 ? '.omp#aaaaaaaaaa' : '.agents#bbbbbbbbbb', at, via: 'read' as const })),
        tasks: [{ at, firstLoad: 0, loadCount: names.length, kind: 'review', model: 'm', outcomes: {} }],
      };
    }),
  };
  const report = buildReport(sample, 30, null, at);
  const json = JSON.stringify(report);
  await using ui = await terminal(async () => report);
  await ui.waitForFrame(text => text.includes('audit'));
  ui.resize(80, 24);
  const pairs = await ui.frame('5');
  expect(pairs).toMatch(/audit \+ test\s+─+\s+0\s+2\s+2/);
  expect(pairs).toMatch(/audit \+ lint\s+─/);
  expect(pairs).not.toMatch(/\.omp|\.agents/);
  const filtered = await ui.frame('f');
  expect(filtered).toContain('lint + test');
  expect(filtered).not.toContain('audit');
  const combinations = await ui.frame('TAB');
  expect(combinations).toMatch(/audit \+ test\s+─/);
  expect(combinations).toMatch(/audit \+ lint \+ test\s+─/);
  expect(combinations).not.toMatch(/\.omp|\.agents|\[\d+\]/);
  expect(JSON.stringify(report)).toBe(json);
});

test('Impact shows the closest source-specific evidence gap before a wide project name', async () => {
  const project = '文'.repeat(48) + '#12345678';
  const sample: Snapshot = {
    ...data, warnings: 0, diagnostics: [], sessions: Array.from({ length: 31 }, (_, i) => {
      const source = i < 11 ? '.omp#1111111111' : '.omp#2222222222';
      const loads = i < 21 ? [{ name: 'audit', source, at, via: 'read' as const }] : [];
      return {
        ...data.sessions[0], id: `private-session-${i}`, project: i < 11 ? 'other' : project, loads,
        tasks: [{
          at, firstLoad: loads.length ? 0 : null, loadCount: loads.length, model: 'm', kind: 'review',
          outcomes: i === 30 ? {} : { tests: false }
        }],
      };
    }),
  };
  await using ui = await terminal(async (days, selected) => buildReport(sample, days, selected, at));
  await ui.waitForFrame(text => text.includes('audit'));
  for (const [width, height] of [[80, 24], [36, 11]]) {
    ui.resize(width, height);
    const selected = await ui.frame('3');
    expect(selected).toContain('1/1');
    expect(selected).toContain('21/21');
    const detail = await ui.frame('RETURN');
    expect(detail).toContain('Exact · Test results');
    expect(detail.replace(/\s+/g, ' ')).toContain('Measured: 10 with, 9 without. Need 10 each.');
    expect(detail).not.toContain('private-session');
    expect(detail).toContain('Esc back');
    expect(detail).toContain('Source: .omp#2222222222');
    expect(await ui.frame('ESCAPE')).toBe(selected);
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
    const detail = await ui.frame('RETURN');
    expect(detail).toContain('! Review');
    expect(detail).toContain('Exact · Test results');
    expect(detail).not.toContain('Exploratory');
    expect(detail).toContain('Esc back');
    expect(detail).toMatch(/With skill:?[ ]+10\/10 \(100%\)/);
    expect(detail).toMatch(/Without skill:?[ ]+0\/10 \(0%\)/);
    expect(detail).toContain('+100 percentage points');
    expect(detail).toContain('Project: proyek-a');
    const end = (await ui.frame('END')).replace(/\s+/g, ' ');
    expect(end).toContain('Difference in adverse outcome rates: +100 percentage points');
    expect(end).toContain('Esc back');
    const back = await ui.frame('ESCAPE');
    expect(back).toContain('Needs review: on');
    expect(back).toContain('› extra');
    expect(await ui.frame('f')).toContain('base');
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

test('scan warnings keep selection across resizing and rescans, then clear resolved details', async () => {
  for (const [width, height] of [[80, 24], [36, 11]]) {
    let scans = 0;
    await using ui = await terminal(async (days, project, refresh) => {
      if (refresh) scans++;
      const diagnostics = scans === 1 ? data.diagnostics : scans === 2 ? [data.diagnostics[1]] : [];
      return buildReport({ ...data, diagnostics, warnings: diagnostics.length }, days, project, at);
    });
    await ui.waitForFrame(text => text.includes('audit'));
    ui.resize(width, height);
    expect(await ui.frame('2', 'END')).toContain('qdpro');
    const panel = await ui.frame('w', 'END');
    expect(panel).toContain('Scan diagnostics');
    expect(panel).toContain('2 warnings');
    expect(panel).toMatch(/› Skills\s+Invalid skill YAML\s+1/);
    const detail = await ui.frame('RETURN');
    expect(detail).toContain('Report impact');
    expect(detail).toContain('Recorded loads');
    expect(await ui.frame('END')).toContain('Suggested action');
    await ui.frame('r');
    expect(await ui.frame('HOME')).toContain('Invalid skill YAML');
    expect(await ui.frame('ESCAPE')).toMatch(/› Skills\s+Invalid skill YAML/);
    ui.resize(width === 80 ? 36 : 80, height === 24 ? 11 : 24);
    expect(await ui.frame('RETURN', 'r')).toContain('No scan warnings');
    expect(await ui.frame('RETURN')).toContain('No scan warnings');
    expect(await ui.frame('ESCAPE', 'RETURN')).toContain('Details · qdpro');
  }
});

test('local inspection follows the selected file, never a replacement at the same index', async () => {
  const root = resolve('private-root', 'sessions');
  const actions: string[] = [];
  const inspection = new Inspection();
  inspection.perform = async (key, file) => {
    actions.push(`${key}:${file.path}`);
    return 'Action received';
  };
  let names = ['one.jsonl', '二.jsonl'];
  await using ui = await terminal(async (days, project) => {
    const group = { ...data.diagnostics[0], count: names.length };
    for (const name of names) inspection.record(group, root, join(root, name), 'No readable session header.');
    return buildReport({ ...data, warnings: names.length, diagnostics: names.length ? [group] : [] }, days, project, at);
  }, false, inspection);
  await ui.waitForFrame(text => text.includes('audit'));
  ui.resize(80, 24);
  expect(await ui.frame('w', 'RETURN', 'END')).toMatch(/› .*二\.jsonl/);
  ui.resize(35, 10);
  expect(await ui.frame('ARROW_UP', 'RETURN', 'o', 'c')).toContain('Resize to 36×11');
  expect(actions).toEqual([]);
  ui.resize(80, 24);
  expect(await ui.frame()).toMatch(/› .*二\.jsonl/);
  expect(await ui.frame('o')).toContain('Action received');
  ui.resize(36, 11);
  const detail = await ui.frame('RETURN');
  expect(detail).toContain('二.jsonl');
  expect(detail).toContain('No readable session header.');
  expect(detail).not.toContain(root);
  expect(await ui.frame('END')).toContain('Suggested action');
  names.reverse();
  await ui.frame('r');
  await ui.frame('c');
  expect(actions).toEqual(['o', 'c'].map(key => `${key}:${join(root, '二.jsonl')}`));
  names = ['one.jsonl'];
  expect(await ui.frame('r')).toContain('Affected locations: 1');
  expect(await ui.frame()).not.toContain('二.jsonl');
  names = [];
  expect(await ui.frame('r')).toContain('No scan warnings');
  await ui.frame('c', 'o');
  expect(actions).toHaveLength(2);
  expect(await ui.frame('ESCAPE')).toContain('audit');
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

test('resize hint ignores hidden navigation and keeps the prior selection', async () => {
  await using ui = await terminal(async (days, project) =>
    buildReport({ ...data, diagnostics: [data.diagnostics[0]], warnings: 1 }, days, project, at));
  await ui.waitForFrame(text => text.includes('audit'));
  for (const [width, height] of [[80, 24], [36, 11]]) {
    ui.resize(width, height);
    expect(await ui.frame('2', 'END')).toContain('2/2');
    ui.resize(35, 10);
    expect(await ui.frame('w', 'END', 'RETURN')).toContain('Resize to 36×11');
    ui.resize(width, height);
    expect(await ui.frame('RETURN')).toContain('Details · qdpro');
    await ui.frame('ESCAPE', '/');
    ui.resize(35, 10);
    expect(await ui.frame('ESCAPE')).toContain('Resize to 36×11');
  }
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

test('the first visible chart keeps its reveal deadline across resizes and finishes at static colors', async () => {
  const clock = new ManualClock();
  await using ui = await createTestRenderer({ width: 36, height: 11, clock });
  const closed = runTui(getReport, { renderer: ui.renderer });
  await Promise.resolve();
  await ui.renderOnce();
  expect(ui.captureCharFrame()).toContain('audit');
  expect(ui.captureCharFrame()).not.toContain('Daily loads');
  clock.advance(800);
  ui.resize(80, 24);

  async function chart(ms = 0) {
    clock.advance(ms);
    await ui.renderOnce();
    const rows = ui.captureSpans().lines.map(line => line.spans);
    const bars = rows.filter(row => row.some(s => s.text.includes('│')) && row.some(s => /[█▓]/.test(s.text)));
    return {
      top: bars[0].find(s => s.text.includes('▓'))!.fg,
      bottom: bars.at(-1)!.find(s => s.text.includes('█'))!.fg,
      legend: rows.flat().find(s => s.text.includes('Reads'))!.fg,
    };
  }

  const start = await chart();
  const text = ui.captureCharFrame();
  const middle = await chart(128);
  expect(ui.captureCharFrame()).toBe(text);
  expect(middle.bottom).not.toEqual(start.bottom);
  expect(middle.top).toEqual(start.top);
  expect(middle.legend).toEqual(start.legend);

  ui.resize(100, 28);
  expect(await chart()).toEqual(middle);
  const beforeEnd = await chart(127);
  const lastFrame = await chart(1);
  expect(lastFrame.top).not.toEqual(beforeEnd.top);
  expect(lastFrame.bottom).toEqual(middle.bottom);
  expect(lastFrame.legend).toEqual(start.legend);
  ui.mockInput.pressKey('m');
  expect(await chart()).toEqual(lastFrame);
  ui.mockInput.pressKey('q');
  await closed;
});

test('a refresh in another tab reveals changed bars once and motion off cancels the transition', async () => {
  const clock = new ManualClock();
  await using ui = await createTestRenderer({ width: 80, height: 24, clock });
  let sample = data;
  const closed = runTui(async (days, project) => buildReport(sample, days, project, at), { renderer: ui.renderer });
  async function topColor() {
    await ui.renderOnce();
    return ui.captureSpans().lines.flatMap(line => line.spans).find(s => s.text.includes('▓'))!.fg;
  }
  await Promise.resolve();
  const initial = await topColor();
  clock.advance(256);
  const final = await topColor();
  expect(initial).not.toEqual(final);
  ui.mockInput.pressKey('2');
  sample = { ...data, sessions: [...data.sessions, { ...data.sessions[0], id: 'second' }] };
  ui.mockInput.pressKey('r');
  await ui.renderOnce();
  clock.advance(500);
  ui.mockInput.pressKey('1');
  expect(await topColor()).toEqual(initial);
  expect(ui.captureCharFrame()).toContain('6 loads');
  ui.mockInput.pressKey('m');
  expect(await topColor()).toEqual(final);
  ui.mockInput.pressKey('m');
  ui.mockInput.pressKey('r');
  await ui.renderOnce();
  expect(await topColor()).toEqual(final);
  ui.mockInput.pressKey('q');
  await closed;
});

test('the logo brightens from left to right while the scan indicator has a fading trail', async () => {
  const clock = new ManualClock();
  await using ui = await createTestRenderer({ width: 80, height: 24, clock });
  const gate = Promise.withResolvers<void>();
  const closed = runTui(async (...args) => {
    await gate.promise;
    return getReport(...args);
  }, { renderer: ui.renderer });
  async function logo(ms: number) {
    clock.advance(ms);
    await ui.renderOnce();
    const letters = ui.captureSpans().lines.flatMap(row => row.spans).filter(s => /[▀▄]/.test(s.text));
    return { left: letters[0].fg, right: letters.at(-1)!.fg };
  }
  try {
    const start = await logo(0);
    const middle = await logo(400);
    const trail = ui.captureSpans().lines.flatMap(row => row.spans).filter(s => s.text.includes('█'));
    expect(trail.at(-1)!.fg).not.toEqual(trail[0].fg);
    expect(middle.left).not.toEqual(start.left);
    expect(middle.right).toEqual(start.right);
    const end = await logo(400);
    expect(end.right).not.toEqual(start.right);
    expect(end.left).toEqual(middle.left);
    ui.mockInput.pressKey('m');
    expect(await logo(0)).toEqual(end);
  } finally {
    gate.resolve();
    ui.mockInput.pressKey('q');
    await closed;
  }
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
    const moving = await ui.frame('m');
    expect(moving).toMatch(/[█▁]{20}/);
    const logo = (screen: string) => screen.split('\n').filter(line => /[▀▄]/.test(line));
    expect(logo(paused)).not.toEqual([]);
    expect(logo(moving)).toEqual(logo(paused));
    ui.resize(35, 10);
    expect(await ui.frame()).toContain('Resize to 36×11');
    ui.resize(80, 24);
    expect(await ui.frame()).toMatch(/[█▁]{20}/);
    expect(await ui.frame('m')).not.toMatch(/[█▁]{20}/);
  } finally {
    gate.resolve();
  }
  const ready = await ui.waitForFrame(text => text.includes('Top 15'));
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

test('scan diagnostics redact private errors, preserve exact public text and keep recovery controls usable', async () => {
  const safe = 'Cannot read the session directory. Check --sessions and read permissions.';
  const fallback = 'Could not open the report. Check --help, input paths and permissions.';
  for (const [width, height] of [[80, 24], [36, 11]]) {
    const requests: unknown[] = [];
    await using ui = await terminal(async (days, project, refresh, signal) => {
      requests.push([days, project, refresh]);
      switch (requests.length) {
        case 1: throw new Error('EACCES: open /private-marker/history.jsonl');
        case 3: throw 'private-marker';
        case 4: throw new Error(`${safe} /private-marker`);
        case 6: throw new Error(safe);
      }
      return getReport(days, project, refresh, signal);
    });
    ui.resize(width, height);
    const check = (frame: string, days: number, message: string) => {
      const text = frame.replace(/\s+/g, ' ');
      expect(text).toContain(`Could not load ${days} days · All projects`);
      expect(text).toContain(message);
      expect(text).not.toContain('private-marker');
      expect(text).toContain('r retry');
      expect(text).toContain('q quit');
    };
    check(await ui.waitForFrame(text => text.includes('Could not load')), 30, fallback);
    expect(await ui.frame('r')).toContain('audit');
    expect(requests[1]).toEqual([30, null, true]);
    const refresh = await ui.frame('r');
    check(refresh, 30, fallback);
    expect(refresh).toContain('Esc back');
    expect(await ui.frame('ESCAPE')).toContain('audit');
    check(await ui.frame('d', 'HOME', 'RETURN'), 7, fallback);
    expect(requests[3]).toEqual([7, null, false]);
    expect(await ui.frame('r')).toContain('7 days · All projects');
    expect(requests[4]).toEqual([7, null, true]);
    check(await ui.frame('r'), 7, safe);
    ui.mockInput.pressKey('q');
    await ui.closed;
  }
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
