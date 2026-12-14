import type { TextRenderable } from '@opentui/core';
import { useRenderer } from '@opentui/react';
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { chartGap, overviewChart, sourcePanelWidth } from '../charts';
import type { Activity } from '../model';
import type { Line } from '../view';
import { Badge, Divider } from './termcn';
import { colors, surfaces } from './theme';
import { Lines, styledLines } from './lines';
import { playReveal } from './reveal';

function Chart({ lines, width, start }: { lines: Line[]; width: number; start?: number }) {
  const { clock } = useRenderer();
  const ref = useRef<TextRenderable>(null);
  useLayoutEffect(() => {
    const chart = ref.current!;
    if (start === undefined) {
      chart.content = styledLines(lines, width);
      return;
    }
    return playReveal(clock, start, 256, frame => {
      chart.content = styledLines(lines, width, frame);
    });
  }, [clock, lines, width, start]);
  return <text ref={ref} height={lines.length} width={width} wrapMode="none" />;
}

export const Overview = memo(function Overview({ activity, summary, width, chartHeight, chartStart, roomy, wide }: {
  activity: Activity; summary: Line[]; width: number; chartHeight: number; chartStart?: number; roomy: boolean; wide: boolean;
}) {
  const chart = useMemo(() => chartHeight ? overviewChart(activity, width, chartHeight, wide) : [],
    [activity, width, chartHeight, wide]);
  const days = activity.activeDays;
  return <box flexDirection="column">
    <box backgroundColor={wide ? surfaces.heading : surfaces.background}>
      <Lines lines={summary} width={width} />
    </box>
    {chartHeight > 0 && <>
      <box flexDirection="row" height={1} marginTop={roomy ? 1 : 0}>
        <box flexDirection="row" gap={1} flexGrow={1}>
          <Badge>{width >= 56 ? '▥ Daily loads · main sessions' : '▥ Daily loads'}</Badge>
          <Divider />
          {!wide && <text fg={colors.muted}>{`${days} active day${days === 1 ? '' : 's'}`}</text>}
        </box>
        {wide && <box flexDirection="row" gap={1} marginLeft={chartGap} width={sourcePanelWidth}>
          <Badge>Load sources</Badge>
          <Divider />
        </box>}
      </box>
      <Chart lines={chart} width={width} start={chartStart} />
    </>}
  </box>;
});
