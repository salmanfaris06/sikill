import { memo, useMemo } from 'react';
import { chartGap, overviewChart, sourcePanelWidth } from '../charts';
import type { Activity } from '../model';
import type { Line } from '../view';
import { Badge, Divider } from './termcn';
import { colors, surfaces } from './theme';
import { Lines } from './lines';

export const Overview = memo(function Overview({ activity, summary, width, chartHeight, frame, roomy, wide }: {
  activity: Activity; summary: Line[]; width: number; chartHeight: number; frame: number; roomy: boolean; wide: boolean;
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
      <Lines lines={chart} width={width} frame={frame} />
    </>}
  </box>;
});
