import type { Activity, ActivityDay, ActivityProject, Load, Session, SkillCount } from './model';

type Counts = Map<string, SkillCount>;

function count(skills: Counts, key: string, { name, source }: Load) {
  const skill = skills.get(key);
  if (skill) skill.loads++;
  else skills.set(key, { name, source, loads: 1 });
}

function ranked(skills: Counts) {
  return [...skills.values()].sort((a, b) => b.loads - a.loads);
}

export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function emptyDay(date: string): ActivityDay {
  return {
    date, loads: 0, sessions: 0, hours: Array(24).fill(0), skills: [],
    via: { read: 0, command: 0, autoload: 0, unknown: 0 },
  };
}

export function activity(sessions: Session[], from: number, now: number): Activity {
  const days = new Map<string, { day: ActivityDay; skills: Counts; lastSession?: string }>();
  const projects = new Map<string, { summary: ActivityProject; skills: Counts }>();
  const result: Activity = {
    total: 0, activeDays: 0, streak: 0, longest: 0, peakHour: null, daily: [], projects: [], sessions: [],
  };
  const hours: number[] = Array(24).fill(0);
  let start = from === -Infinity ? Infinity : from;
  for (const session of sessions) {
    const { id, project } = session;
    let group = projects.get(project);
    let first = Infinity, last = -Infinity, loads = 0;
    const skills: Counts = new Map();
    for (const load of session.loads) {
      const { at, via, name, source } = load;
      if (at < from || at > now) continue;
      if (!group) {
        group = { summary: { project, loads: 0, sessions: 0, skills: [] }, skills: new Map() };
        projects.set(project, group);
      }
      const time = new Date(at);
      const date = dateKey(time);
      let entry = days.get(date);
      if (!entry) {
        entry = { day: emptyDay(date), skills: new Map() };
        days.set(date, entry);
      }
      const { day } = entry;
      // Loads from one session stay together even when timestamps are out of order.
      if (entry.lastSession !== id) {
        day.sessions++;
        entry.lastSession = id;
      }
      const hour = time.getHours();
      day.hours[hour]++;
      hours[hour]++;
      day.via[via]++;
      day.loads++;
      group.summary.loads++;
      const key = `${name.length}:${name}${source}`;
      count(entry.skills, key, load);
      count(group.skills, key, load);
      count(skills, key, load);
      first = Math.min(first, at);
      last = Math.max(last, at);
      loads++;
    }
    if (!loads || !group) continue;
    group.summary.sessions++;
    start = Math.min(start, first);
    result.total += loads;
    result.sessions.push({ id, agent: session.agent, project, first, last, loads, skills: ranked(skills) });
  }
  result.sessions.sort((a, b) => b.last - a.last);
  for (const { summary, skills } of projects.values()) {
    summary.skills = ranked(skills);
    result.projects.push(summary);
  }
  result.projects.sort((a, b) => b.loads - a.loads);
  if (!result.total && from === -Infinity) return result;
  result.activeDays = days.size;
  if (result.total) result.peakHour = hours.indexOf(Math.max(...hours));
  const cursor = new Date(start);
  cursor.setHours(0, 0, 0, 0);
  while (cursor.getTime() <= now) {
    const date = dateKey(cursor);
    const entry = days.get(date);
    if (entry) {
      entry.day.skills = ranked(entry.skills);
      result.daily.push(entry.day);
      result.streak++;
      result.longest = Math.max(result.longest, result.streak);
    } else {
      result.daily.push(emptyDay(date));
      result.streak = 0;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return result;
}
