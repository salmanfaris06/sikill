import { fg, StyledText } from '@opentui/core';
import { memo } from 'react';
import { clip, type Line, type Segment } from '../view';
import { revealPalette } from './reveal';
import { colors } from './theme';

function paint(value: string, { tone = 'normal', barLevel }: Segment, frame?: number) {
  if (frame !== undefined && barLevel !== undefined && (tone === 'read' || tone === 'command' || tone === 'other')) {
    return fg(revealPalette(frame, barLevel)[tone])(value);
  }
  return fg(colors[tone])(value);
}

// Batch the chart and scrollable documents instead of mounting one node per terminal cell.
export function styledLines(lines: Line[], width: number, frame?: number) {
  const chunks = [];
  for (const [index, line] of lines.entries()) {
    if (index) chunks.push(fg(colors.normal)('\n'));
    if (!line.spans) {
      chunks.push(paint(clip(line.text, width), line));
      continue;
    }
    let left = width;
    for (const span of line.spans) {
      if (!left) break;
      const value = clip(span.text, left);
      left -= Bun.stringWidth(value);
      chunks.push(paint(value, span, frame));
    }
  }
  return new StyledText(chunks);
}

export const Lines = memo(function Lines({ lines, width }: { lines: Line[]; width: number }) {
  if (!lines.length) return null;
  return <text height={lines.length} width={width} wrapMode="none" content={styledLines(lines, width)} />;
});
