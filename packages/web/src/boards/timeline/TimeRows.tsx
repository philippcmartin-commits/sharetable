import { memo } from 'react';
import { locale } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { Bar } from '../dates/Bar.tsx';
import type { BarText } from '../dates/barLook.ts';
import { dateOf } from '../dates/days.ts';
import type { Day } from '../dates/days.ts';
import type { Can, DatedItem } from '../dates/useDates.ts';
import type { Laid, Row } from './lanes.ts';
import type { Scale, Tick } from './scales.ts';
import styles from './Timeline.module.css';

const NUMBERS = new Intl.NumberFormat(locale());
/** The names of the groups, or of the records if there are none, in the column that stays at the left. */
export const GroupNames = memo(function GroupNames({ rows }: { rows: readonly Row[] }) {
  return rows.map(({ key, label, hue, count, top, height }) => (
    <div key={key} className={styles['group']} style={{ top, height }}><h3 className={hue && styles['option']} data-hue={hue}>{label}</h3><span>{NUMBERS.format(count)}</span></div>
  ));
});
interface AreaProps {
  bars: readonly Laid<DatedItem>[]; rows: readonly Row[]; ticks: readonly Tick[]; scale: Scale; origin: Day; width: number;
  /** The left edge of the visible part, within a day. */ edge: number; first: Day; last: Day; today: Day; over: Day | null;
  textOf: (item: DatedItem) => BarText; can: Can; stop: string | null; held: string | null; waiting: ReadonlySet<string>;
}
/** The bars, and behind them the lines of the days. Only what lies in the visible days. */
export const Area = memo(function Area({ bars, rows, ticks, scale, origin, width, edge, first, last, today, over, textOf, can, stop, held, waiting }: AreaProps) {
  const x = (day: number): number => (day - origin) * width;
  return (
    <>
      {ticks.map(({ from, to }) => {
        const isWeekend = scale === 'day' && dateOf(from).dayOfWeek > 5;
        return <i key={from} className={names(styles['line'], isWeekend && styles['weekend'])} style={{ left: x(from), width: (to - from) * width }} />;
      })}
      {rows.map(({ key, top, height }) => <i key={key} className={styles['row']} style={{ top, height, left: x(first), width: (last - first) * width }} />)}
      {today >= first && today <= last && <i className={styles['today']} style={{ left: x(today + 0.5) }} />}
      {over !== null && <i className={styles['over']} style={{ left: x(over), width: Math.max(3, width) }} />}
      {bars.map(({ item, top }) => {
        const { first: from, last: to } = item.span;
        const long = Math.max(6, (to - from + 1) * width - 2);
        // The name of a bar that began earlier stays in sight. Only the words move, because a new width for each bar is slow.
        return (
          <Bar key={item.id} item={item} textOf={textOf} can={can} top={top + 3} left={`${x(from) + 1}px`} width={`${long}px`} shift={Math.max(0, Math.min(long - 24, Math.round(x(edge) - x(from))))}
            isStop={item.id === stop} isPending={waiting.has(item.id)} isHeld={item.id === held} />
        );
      })}
    </>
  );
});
