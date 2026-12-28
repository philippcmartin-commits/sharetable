import { addToDay, dayOf, startOfDay } from '@sharetable/shared';

export type Interval = 'day' | 'week' | 'month' | 'quarter' | 'year';

/** The first day of the week, month and so on that this day is in. Weeks begin on Monday. */
export function firstDayOf(day: string, interval: Interval): string {
  const date = Temporal.PlainDate.from(day);
  switch (interval) {
    case 'day': return day;
    case 'week': return date.subtract({ days: date.dayOfWeek - 1 }).toString();
    case 'month': return date.with({ day: 1 }).toString();
    case 'quarter': return date.with({ month: date.month - (date.month - 1) % 3, day: 1 }).toString();
    case 'year': return date.with({ month: 1, day: 1 }).toString();
  }
}

const DAY_MS = 86_400_000;
/** `dayOf` for many moments in one zone. Working out a day takes far longer than looking whether a moment is in one that is known. */
export function dayFinder(timeZone: string): (ms: number) => string {
  /** By the day in UTC, which touches two or three days of any zone. */
  const known = new Map<number, { from: number; to: number; day: string }[]>();
  return (ms) => {
    const key = Math.floor(ms / DAY_MS);
    const near = known.get(key) ?? [];
    const found = near.find(({ from, to }) => from <= ms && ms < to);
    if (found) return found.day;
    const day = dayOf(ms, timeZone);
    near.push({ from: startOfDay(day, timeZone), to: startOfDay(addToDay(day, { days: 1 }), timeZone), day });
    known.set(key, near);
    return day;
  };
}
