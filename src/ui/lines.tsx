import { fg, StyledText } from '@opentui/core';
import { memo } from 'react';
import { clip, type Line, type Tone } from '../view';
import { colors, fade } from './theme';

function paint(value: string, tone: Tone, frame: number) {
  const color = tone === 'read' || tone === 'command' || tone === 'other' ? fade[frame][tone] : colors[tone];
  return fg(color)(value);
}

// Batch the chart and scrollable documents instead of mounting one node per terminal cell.
export function styledLines(lines: Line[], width: number, frame = 3) {
  const chunks = [];
  for (const [index, line] of lines.entries()) {
    if (index) chunks.push(fg(colors.normal)('\n'));
    if (!line.spans) {
      chunks.push(paint(clip(line.text, width), line.tone ?? 'normal', frame));
      continue;
    }
    let left = width;
    for (const span of line.spans) {
      if (!left) break;
      const value = clip(span.text, left);
      left -= Bun.stringWidth(value);
      chunks.push(paint(value, span.tone ?? 'normal', frame));
    }
  }
  return new StyledText(chunks);
}

export const Lines = memo(function Lines({ lines, width }: { lines: Line[]; width: number }) {
  if (!lines.length) return null;
  return <text height={lines.length} width={width} wrapMode="none" content={styledLines(lines, width)} />;
});
