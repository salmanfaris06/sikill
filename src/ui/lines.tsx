import { fg, StyledText } from '@opentui/core';
import { memo } from 'react';
import { clip, type Line, type Tone } from '../view';
import { colors, fade } from './theme';

function paint(value: string, tone: Tone, frame: number) {
  const color = tone === 'read' || tone === 'command' || tone === 'other' ? fade[frame][tone] : colors[tone];
  return fg(color)(value);
}

// Batch the chart and scrollable documents instead of mounting one node per terminal cell.
export const Lines = memo(function Lines({ lines, width, frame = 3 }: {
  lines: Line[]; width: number; frame?: number;
}) {
  if (!lines.length) return null;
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
  return <text height={lines.length} width={width} wrapMode="none" content={new StyledText(chunks)} />;
});
