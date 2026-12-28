import type { DateOperand, DateRange } from '../model/dates.ts';
import { addToDay, dayOf, startOfDay, weekdayOf } from './days.ts';

/** First and last day, both included. */
interface Days { from: string; to: string; timeZone: string }

const SINGLE: Record<Exclude<DateOperand['mode'], 'daysAgo' | 'daysFromNow' | 'exactDate'>, { days?: number; months?: number }> = {
  today: { days: 0 }, tomorrow: { days: 1 }, yesterday: { days: -1 }, oneWeekAgo: { days: -7 }, oneWeekFromNow: { days: 7 }, oneMonthAgo: { months: -1 }, oneMonthFromNow: { months: 1 },
};
export function dayOfOperand(operand: DateOperand, nowMs: number): Days {
  const { timeZone } = operand;
  const day = operand.mode === 'exactDate' ? operand.date : addToDay(dayOf(nowMs, timeZone), operand.mode === 'daysAgo' ? { days: -operand.days }
    : operand.mode === 'daysFromNow' ? { days: operand.days } : SINGLE[operand.mode]);
  return { from: day, to: day, timeZone };
}

/** "past" and "next" include today. A week starts on Sunday, as in WEEKNUM. */
export function daysOfRange(range: DateRange, nowMs: number): Days {
  const { timeZone } = range;
  const today = dayOf(nowMs, timeZone);
  const days = (from: string, to: string): Days => ({ from, to, timeZone });
  switch (range.mode) {
    case 'pastDays': return days(addToDay(today, { days: -range.days }), today);
    case 'nextDays': return days(today, addToDay(today, { days: range.days }));
    case 'pastWeek': return days(addToDay(today, { days: -7 }), today);
    case 'pastMonth': return days(addToDay(today, { months: -1 }), today);
    case 'pastYear': return days(addToDay(today, { years: -1 }), today);
    case 'nextWeek': return days(today, addToDay(today, { days: 7 }));
    case 'nextMonth': return days(today, addToDay(today, { months: 1 }));
    case 'nextYear': return days(today, addToDay(today, { years: 1 }));
    case 'thisWeek': { const sunday = addToDay(today, { days: -(weekdayOf(today) % 7) }); return days(sunday, addToDay(sunday, { days: 6 })); }
    case 'thisMonth': { const first = `${today.slice(0, 8)}01`; return days(first, addToDay(addToDay(first, { months: 1 }), { days: -1 })); }
    case 'thisYear': return days(`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`);
  }
}

/** -1: before these days, 0: within, 1: after. Days are compared as days, times as instants in the zone of the condition. */
export function placeIn(days: Days): (value: string) => -1 | 0 | 1 {
  const start = startOfDay(days.from, days.timeZone);
  const end = startOfDay(addToDay(days.to, { days: 1 }), days.timeZone);
  return (value) => {
    if (value.length === 10) return value < days.from ? -1 : value > days.to ? 1 : 0;
    const at = Date.parse(value);
    return at < start ? -1 : at >= end ? 1 : 0;
  };
}
