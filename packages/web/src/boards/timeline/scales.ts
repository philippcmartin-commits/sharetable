import { t } from '@sharetable/shared';
import { dateOf, dayOf, weekStart } from '../dates/days.ts';
import type { Day } from '../dates/days.ts';
import { dayName } from '../dates/names.ts';

export type Scale = 'day' | 'week' | 'month' | 'quarter';
/** Pixels for one day. */
export const DAY_WIDTH: Readonly<Record<Scale, number>> = { day: 48, week: 18, month: 5, quarter: 1.75 };
type Unit = Scale | 'year';
/** The two lines of the head. */
const LINES: Readonly<Record<Scale, readonly [Unit, Unit]>> = { day: ['month', 'day'], week: ['month', 'week'], month: ['year', 'month'], quarter: ['year', 'quarter'] };
/** `to`: the first day after it. */
export interface Tick { from: Day; to: Day; label: string }

function startOf(unit: Unit, day: Day, firstDay: number): Day {
  if (unit === 'day') return day;
  if (unit === 'week') return weekStart(day, firstDay);
  const date = dateOf(day);
  return dayOf(date.with({ day: 1, month: unit === 'year' ? 1 : unit === 'quarter' ? date.month - ((date.month - 1) % 3) : date.month }));
}
function nextOf(unit: Unit, start: Day): Day {
  if (unit === 'day') return start + 1;
  if (unit === 'week') return start + 7;
  return dayOf(dateOf(start).add({ months: unit === 'year' ? 12 : unit === 'quarter' ? 3 : 1 }));
}
function labelOf(unit: Unit, scale: Scale, start: Day): string {
  switch (unit) {
    case 'day': return dayName(start, 'weekdayAndDay');
    case 'week': return dayName(start, 'dayAndMonth');
    case 'month': return dayName(start, scale === 'month' ? 'monthLong' : 'month');
    case 'quarter': return t('Q{number}', { number: Math.ceil(dateOf(start).month / 3) });
    case 'year': return dayName(start, 'year');
  }
}
/** The parts of the two lines that touch these days. */
export function ticksOf(scale: Scale, first: Day, last: Day, firstDay: number): { upper: Tick[]; lower: Tick[] } {
  const line = (unit: Unit): Tick[] => {
    const ticks: Tick[] = [];
    for (let from = startOf(unit, first, firstDay); from <= last; from = nextOf(unit, from)) ticks.push({ from, to: nextOf(unit, from), label: labelOf(unit, scale, from) });
    return ticks;
  };
  const [upper, lower] = LINES[scale];
  return { upper: line(upper), lower: line(lower) };
}
