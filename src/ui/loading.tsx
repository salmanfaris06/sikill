import spinners from 'cli-spinners';
import { useEffect, useState } from 'react';
import { fitIdentifier } from '../view';
import { colors } from './theme';

const { frames, interval } = spinners.material;

// Only the bar repaints while a scan is pending. Skip missed frames after a busy read.
function MaterialSpinner() {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(() => {
      setFrame(Math.floor((performance.now() - start) / interval) % frames.length);
    }, interval);
    return () => clearInterval(timer);
  }, []);
  return <text fg={colors.read} height={1}>{frames[frame]}</text>;
}

export function Loading({ scope, width, motion, compact = false }: {
  scope: string; width: number; motion: boolean; compact?: boolean;
}) {
  const bar = motion ? <MaterialSpinner /> : <text fg={colors.rule} height={1}>{'─'.repeat(frames[0].length)}</text>;
  const controls = <text fg={colors.muted} height={1}>
    {(!compact || width >= 42) && <span><span fg={colors.accent}>m</span>{` motion:${motion ? 'on' : 'off'}   `}</span>}
    <span fg={colors.accent}>q</span> quit
  </text>;

  if (compact) return <box height={2}>
    <text fg={colors.normal} height={1}>Loading {fitIdentifier(scope, width - 8)}</text>
    <box flexDirection="row" justifyContent="space-between" height={1}>{bar}{controls}</box>
  </box>;

  return <box width="100%" height="100%" alignItems="center">
    <box flexGrow={1} justifyContent="center" alignItems="center" gap={1}>
      <ascii-font text="sikill" font="tiny" color={colors.accent} selectable={false} />
      {bar}
      <box alignItems="center">
        <text fg={colors.normal}><b>Loading local sessions</b></text>
        <text fg={colors.muted}>{fitIdentifier(scope, width)}</text>
      </box>
    </box>
    {controls}
  </box>;
}
