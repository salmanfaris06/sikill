import { expect, test } from 'bun:test';
import { activity } from '../src/activity';
import type { Load, Session } from '../src/model';

const at = (day: number, hour: number) => new Date(2026, 4, day, hour).getTime();
const global = { name: 'review', source: 'global' };
const local = { name: 'review', source: 'project' };
const load = (at: number, via: Load['via'] = 'read'): Load => ({ ...global, at, via });

function session(id: string, project: string, ...loads: Load[]): Session {
  return { id, project, loads, tasks: [], subagent: false, incomplete: false, durationMs: null, cost: null };
}

test('batas inklusif, jam lokal, dan sesi lintas tengah malam tanpa duplikasi', () => {
  const from = at(1, 23), now = at(2, 0);
  const data = activity([
    session('a', 'x', load(now + 1), load(now, 'command'), load(from), load(from - 1), load(now, 'autoload')),
    session('b', 'x', load(from, 'unknown')),
    session('c', 'y', load(from - 1)),
  ], from, now);
  expect(data.total).toBe(4);
  expect(data.peakHour).toBe(0);
  expect(data.daily.map(d => [d.date, d.sessions, d.loads])).toEqual([['2026-05-01', 2, 2], ['2026-05-02', 1, 2]]);
  expect(data.daily[0].hours).toEqual([...Array(23).fill(0), 2]);
  expect(data.daily[1].hours).toEqual([2, ...Array(23).fill(0)]);
  expect(data.daily[0].via).toEqual({ read: 1, unknown: 1, command: 0, autoload: 0 });
  expect(data.daily[1].via).toEqual({ read: 0, unknown: 0, command: 1, autoload: 1 });
  expect(data.sessions).toEqual([
    { id: 'a', project: 'x', first: from, last: now, loads: 3, skills: [{ ...global, loads: 3 }] },
    { id: 'b', project: 'x', first: from, last: from, loads: 1, skills: [{ ...global, loads: 1 }] },
  ]);
  expect(data.projects).toEqual([{ project: 'x', sessions: 2, loads: 4, skills: [{ ...global, loads: 4 }] }]);
});

test('seluruh riwayat dimulai pada pemuatan paling awal dan hari kosong memutus rentetan', () => {
  const sessions = [session('a', 'x', load(at(4, 8)), load(at(1, 9)), load(at(2, 8)))];
  const data = activity(sessions, -Infinity, at(4, 12));
  expect(data.daily.map(d => d.loads)).toEqual([1, 1, 0, 1]);
  expect(data).toMatchObject({ activeDays: 3, longest: 2, streak: 1, peakHour: 8 });
  expect(activity(sessions, -Infinity, at(5, 0))).toMatchObject({ streak: 0, longest: 2 });
});

test('tanpa pemuatan, hanya periode terbatas yang menampilkan hari kosong', () => {
  const now = at(2, 0);
  expect(activity([], -Infinity, now)).toEqual({
    total: 0, activeDays: 0, longest: 0, streak: 0, peakHour: null, daily: [], sessions: [], projects: [],
  });
  const data = activity([], at(1, 12), now);
  expect(data.peakHour).toBeNull();
  expect(data.daily.map(d => d.date)).toEqual(['2026-05-01', '2026-05-02']);
  for (const day of data.daily) {
    expect(day).toMatchObject({ loads: 0, sessions: 0, skills: [], hours: Array(24).fill(0) });
  }
});

test('nama sama dengan sumber berbeda tetap terpisah pada tiap peringkat', () => {
  const now = at(2, 9);
  const projectLoad = { ...load(now), ...local };
  const data = activity([
    session('a', 'x', load(now - 1)),
    session('b', 'y', load(now), projectLoad, projectLoad, projectLoad),
  ], -Infinity, now);
  expect(data.projects.map(p => p.project)).toEqual(['y', 'x']);
  expect(data.sessions.map(s => s.id)).toEqual(['b', 'a']);
  const skills = [{ ...local, loads: 3 }, { ...global, loads: 1 }];
  expect(data.sessions[0].skills).toEqual(skills);
  expect(data.projects[0].skills).toEqual(skills);
  expect(data.daily[0].skills).toEqual([{ ...local, loads: 3 }, { ...global, loads: 2 }]);
});
