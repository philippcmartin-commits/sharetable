import { memo } from 'react';
import { t, tCount } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { Say } from '../../parts/Say.tsx';
import { Bar } from '../dates/Bar.tsx';
import type { BarText } from '../dates/barLook.ts';
import { dateOf } from '../dates/days.ts';
import type { Day } from '../dates/days.ts';
import { dayName } from '../dates/names.ts';
import type { Can, DatedItem } from '../dates/useDates.ts';
import type { Week } from './weeks.ts';
import styles from './Calendar.module.css';

/** Height of one bar with the gap below it, and of the line with the number of the day. */ export const LANE = 24;
export const TOP = 28;
export interface RowLook { textOf: (item: DatedItem) => BarText; can: Can; today: Day; canAdd: boolean }
interface Props {
  week: Week<DatedItem>; look: RowLook; /** The month in the middle of attention; days of others are pale. null: none are. */ month: number | null;
  /** The day that arrow keys go from, if it is in this week. */ active: Day | null; /** The bar that Tab goes to. */ stop: string | null;
  held: string | null; /** The day below a record from the side. */ over: Day | null; waiting: ReadonlySet<string>;
  height: number; /** Bars outside of these rows are not drawn. */ from?: number; to?: number;
}
/** Seven days next to each other. A bar stands in the cell of its first day and reaches over those after it. */
export const WeekRow = memo(function WeekRow({ week, look: { textOf, can, today, canAdd }, month, active, stop, held, over, waiting, height, from = 0, to = Infinity }: Props) {
  const hasMore = week.hidden.some((count) => count > 0);
  return (
    <tr style={{ height }}>
      {[0, 1, 2, 3, 4, 5, 6].map((column) => {
        const day = week.first + column;
        const date = dateOf(day);
        const [count, hidden] = [week.counts[column] ?? 0, week.hidden[column] ?? 0];
        return (
          <td key={column} data-day={day} aria-selected={day === active} title={canAdd ? t('Click for a new record') : undefined}
            className={names(styles['day'], month !== null && date.month !== month && styles['other'], day === today && styles['today'], day === over && styles['over'])}>
            <button type="button" data-number="" tabIndex={day === active ? 0 : -1} className={styles['number']} aria-current={day === today ? 'date' : undefined}
              aria-label={count === 0 ? t('{day}, no records', { day: dayName(day, 'whole') }) : tCount(count, '{day}, {count} record', '{day}, {count} records', { day: dayName(day, 'whole') })}>
              {date.day === 1 && month !== null ? dayName(day, 'dayAndMonth') : date.day}
            </button>
            {week.bars.map(({ item, lane, from: first, to: last, isFromBefore, isGoingOn }) => first === column && ((lane >= from && lane <= to) || item.id === stop) && (
              <Bar key={item.id} item={item} textOf={textOf} can={can} left={isFromBefore ? '0px' : '3px'} top={TOP + lane * LANE} isFromBefore={isFromBefore} isGoingOn={isGoingOn}
                /* no text */ width={`calc(${(last - first + 1) * 100}% + ${last - first}px - ${(isFromBefore ? 0 : 3) + (isGoingOn ? 0 : 3)}px)`}
                isStop={item.id === stop} isPending={waiting.has(item.id)} isHeld={item.id === held} />
            ))}
            {hasMore && hidden > 0 && <button type="button" data-more="" tabIndex={-1} className={styles['more']}
              aria-label={tCount(hidden, '{count} more on {day}', '{count} more on {day}', { day: dayName(day, 'whole') })}>
              <Say count={hidden} one="{count}<more> more</more>" text="{count}<more> more</more>" more={(words) => <span>{words}</span>} /></button>}
          </td>
        );
      })}
    </tr>
  );
});
