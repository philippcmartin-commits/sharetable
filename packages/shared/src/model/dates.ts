import { z } from 'zod';

import { phrase } from '../language/speech.ts';

const known = new Map<string, boolean>();
export const timeZoneSchema = z.string().max(64).refine((zone) => {
  // Asked of both that work with it. `Intl` also takes "PST" or "IST", which then fail in every calculation, and Temporal the zone out of a whole date, which `Intl` can't write.
  let isKnown = known.get(zone);
  if (isKnown === undefined) {
    try { Temporal.Now.instant().toZonedDateTimeISO(zone); new Intl.DateTimeFormat('en', { timeZone: zone }); isKnown = true; } catch { isKnown = false; }
    if (known.size >= 1000) known.clear();
    known.set(zone, isKnown);
  }
  return isKnown;
}, phrase('Unknown time zone'));

/** Calendar day without a time, for example 2026-12-25. */
export const daySchema = z.iso.date();
/** Point in time, always stored in UTC. */
export const instantSchema = z.iso.datetime();

/** The right side of a date condition. It carries its own time zone, because "today" depends on it. */
export const dateOperandSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.enum(['today', 'tomorrow', 'yesterday', 'oneWeekAgo', 'oneWeekFromNow', 'oneMonthAgo', 'oneMonthFromNow']), timeZone: timeZoneSchema }),
  z.object({ mode: z.enum(['daysAgo', 'daysFromNow']), days: z.int().min(0).max(36500), timeZone: timeZoneSchema }),
  z.object({ mode: z.literal('exactDate'), date: daySchema, timeZone: timeZoneSchema }),
]);
export type DateOperand = z.infer<typeof dateOperandSchema>;

/** Used with the operator "isWithin". */
export const dateRangeSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.enum(['pastWeek', 'pastMonth', 'pastYear', 'nextWeek', 'nextMonth', 'nextYear', 'thisWeek', 'thisMonth', 'thisYear']),
    timeZone: timeZoneSchema,
  }),
  z.object({ mode: z.enum(['pastDays', 'nextDays']), days: z.int().min(1).max(36500), timeZone: timeZoneSchema }),
]);
export type DateRange = z.infer<typeof dateRangeSchema>;
