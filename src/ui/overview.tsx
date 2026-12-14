import type { TextRenderable } from '@opentui/core';
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { chartGap, overviewChart, sourcePanelWidth } from '../charts';
import type { Activity } from '../model';
import type { Line } from '../view';
import { Badge, Divider } from './termcn';
import { colors, surfaces } from './theme';
import { Lines, styledLines } from './lines';

function Chart({ lines, width, animate }: { lines: Line[]; width: number; animate: boolean }) {
  const ref = useRef<TextRenderable>(null);
  useLayoutEffect(() => {
    if (!animate) return;
    const start = performance.now();
    const timer = setInterval(() => {
      const frame = Math.min(3, Math.floor((performance.now() - start) / 60));
      if (frame === 3) clearInterval(timer);
      if (ref.current) ref.current.content = styledLines(lines, width, frame);
    }, 60);
    return () => clearInterval(timer);
  }, [lines, width, animate]);
  return <text ref={ref} height={lines.length} width={width} wrapMode="none"
    content={styledLines(lines, width, animate ? 0 : 3)} />;
}

export const Overview = memo(function Overview({ activity, summary, width, chartHeight, animate, roomy, wide }: {
  activity: Activity; summary: Line[]; width: number; chartHeight: number; animate: boolean; roomy: boolean; wide: boolean;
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
      <Chart lines={chart} width={width} animate={animate} />
    </>}
  </box>;
});
