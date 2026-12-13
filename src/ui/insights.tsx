import type { Item, View } from '../dashboard';
import type { Activity } from '../model';
import { clip, line, type Line, type Segment } from '../view';
import { Lines } from './lines';
import { surfaces } from './theme';

// Keep the selected row's context in a fixed-height strip, outside the scrolling page.
function strip(width: number, title: string, details: Segment[]): Line {
  const room = width - details.reduce((n, s) => n + Bun.stringWidth(s.text), 0) - 3;
  if (room < 6) return line(details);
  const name = clip(title, room);
  return line([{ text: '▌ ', tone: 'accent' }, { text: name },
  { text: ' '.repeat(room - Bun.stringWidth(name) + 1) }, ...details]);
}

function insight(view: View, item: Item, width: number, activity: Activity): Line | undefined {
  if ((view === 'Pairs' || view === 'Combinations') && 'tasks' in item) {
    const title = view === 'Pairs' ? 'Other skills may be present' : 'Full skill set per task';
    const observed = item.evidence?.observed;
    return strip(width, title, [
      { text: `${item.tasks} task${item.tasks === 1 ? '' : 's'}  `, tone: 'accent' },
      { text: observed === undefined ? 'Evidence unavailable' : `${observed} observed  ${item.tasks - observed} unknown`, tone: 'highlight' },
    ]);
  }
  if (view === 'Daily' || view === 'Projects' || view === 'Sessions') {
    const title = view === 'Daily' ? 'Hourly loads · local time' : view === 'Projects' ? 'Projects by loads' : 'Latest load first · local time';
    return strip(width, title, [
      { text: `${activity.activeDays} active day${activity.activeDays === 1 ? '' : 's'}  `, tone: 'muted' },
      { text: `${activity.sessions.length} session${activity.sessions.length === 1 ? '' : 's'}  `, tone: 'highlight' },
      { text: `${activity.total} load${activity.total === 1 ? '' : 's'}`, tone: 'accent' },
    ]);
  }
  if ((view === 'Main' || view === 'Subagents') && 'daily' in item) {
    const { read, command, autoload, unknown } = item.via;
    return strip(width, item.name, [
      { text: `${item.loads} load${item.loads === 1 ? '' : 's'}  ` },
      { text: `█ Reads ${read}  `, tone: 'read' },
      { text: `▓ Commands ${command}  `, tone: 'command' },
      { text: `░ Other ${autoload + unknown}`, tone: 'other' },
    ]);
  }
  if (view === 'Unobserved' && 'sources' in item) {
    return strip(width, 'No loads in this selection', [
      { text: 'Enter ', tone: 'accent' }, { text: 'inspect installations', tone: 'muted' },
    ]);
  }
}

export function listInsight(view: View, item: Item | undefined, width: number, activity: Activity) {
  if (!item || width < 64) return null;
  const summary = insight(view, item, width, activity);
  return summary ? <box height={1} backgroundColor={surfaces.heading}>
    <Lines lines={[summary]} width={width} />
  </box> : null;
}
