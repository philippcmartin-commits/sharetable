import { dateOf, dayOf, weekStart } from '../dates/days.ts';
import type { Day } from '../dates/days.ts';

type Scale = 'month' | 'week';
/** What is on the screen: whole weeks, from the first to the last day. A month shows the weeks that it touches, so four to six. */
export function pageOf(day: Day, scale: Scale, firstDay: number): { first: Day; last: Day } {
  if (scale === 'week') { const first = weekStart(day, firstDay); return { first, last: first + 6 }; }
  const month = dateOf(day).with({ day: 1 });
  return { first: weekStart(dayOf(month), firstDay), last: weekStart(dayOf(month.add({ months: 1 }).subtract({ days: 1 })), firstDay) + 6 };
}
/** The same day a month or a week further. 31 January becomes the last day of February. */
export const turned = (day: Day, scale: Scale, by: 1 | -1): Day => (scale === 'week' ? day + 7 * by : dayOf(dateOf(day).add({ months: by })));
/** Where an arrow key goes from a day. */
export function dayAfter(key: string, day: Day, firstDay: number): Day | null {
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[key];
  if (by !== undefined) return day + by;
  if (key === 'Home') return weekStart(day, firstDay);
  if (key === 'End') return weekStart(day, firstDay) + 6;
  return key === 'PageUp' ? turned(day, 'month', -1) : key === 'PageDown' ? turned(day, 'month', 1) : null;
}
