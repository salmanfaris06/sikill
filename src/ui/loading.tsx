import { fg, StyledText, type ASCIIFontRenderable, type TextRenderable } from '@opentui/core';
import { useRenderer } from '@opentui/react';
import spinners from 'cli-spinners';
import { useLayoutEffect, useRef } from 'react';
import { fitIdentifier } from '../view';
import { playReveal, revealPalette } from './reveal';
import { colors, fade } from './theme';

const letters = Array.from('sikill');

function Wordmark() {
  const { clock } = useRenderer();
  const refs = useRef<(ASCIIFontRenderable | null)[]>([]);
  useLayoutEffect(() => {
    let previous = 0;
    return playReveal(clock, clock.now(), 800, frame => {
      refs.current.forEach((letter, i) => {
        const position = i / (letters.length - 1);
        const color = revealPalette(frame, position).accent;
        if (letter && color !== revealPalette(previous, position).accent) letter.color = color;
      });
      previous = frame;
    });
  }, [clock]);
  return <box flexDirection="row" gap={1}>
    {letters.map((letter, i) => <ascii-font key={i} ref={node => { refs.current[i] = node; }}
      text={letter} font="tiny" selectable={false} color={fade[0].accent} />)}
  </box>;
}

const { frames, interval } = spinners.material;
const trail = [colors.selected, colors.read, fade[2].read, fade[1].read];
const painted = new Map<string, StyledText>();

function lightTrail(bar: string) {
  const cached = painted.get(bar);
  if (cached) return cached;
  // The head can wrap to the left while the tail is still on the right.
  const edge = bar.indexOf('█▁');
  const head = edge < 0 ? bar.length - 1 : edge;
  const content = new StyledText(Array.from(bar, (cell, i) => {
    const distance = (head - i + bar.length) % bar.length;
    return fg(cell === '▁' ? colors.rule : trail[distance] ?? fade[0].read)(cell);
  }));
  painted.set(bar, content);
  return content;
}

function MaterialSpinner() {
  const { clock } = useRenderer();
  const ref = useRef<TextRenderable>(null);
  useLayoutEffect(() => {
    const start = clock.now();
    const timer = clock.setInterval(() => {
      const index = Math.floor((clock.now() - start) / interval) % frames.length;
      if (ref.current) ref.current.content = lightTrail(frames[index]);
    }, interval);
    return () => clock.clearInterval(timer);
  }, [clock]);
  return <text ref={ref} height={1} content={lightTrail(frames[0])} />;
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
      {motion ? <Wordmark /> : <ascii-font text="sikill" font="tiny" color={colors.accent} selectable={false} />}
      {bar}
      <box alignItems="center">
        <text fg={colors.normal}><b>Loading local sessions</b></text>
        <text fg={colors.muted}>{fitIdentifier(scope, width)}</text>
      </box>
    </box>
    {controls}
  </box>;
}
