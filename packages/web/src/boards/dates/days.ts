/** A day as a number, counted from 1 January 1970. So days can be compared, and the difference is a number of days. */
export type Day = number;
const FIRST = Temporal.PlainDate.from('1970-01-01');

export const dateOf = (day: Day): Temporal.PlainDate => FIRST.add({ days: day });
export const isoOf = (day: Day): string => dateOf(day).toString();
export const dayOf = (date: Temporal.PlainDate | string): Day => FIRST.until(date).days;
export const todayIn = (timeZone?: string): Day => dayOf(Temporal.Now.plainDateISO(timeZone));

/** 1 for Monday to 7 for Sunday: where a week begins for the people who speak like this. */
export function firstWeekday(locale: string): number {
  // Newer browsers have a function, older ones a property, and some neither.
  const known = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
  const found = known.getWeekInfo?.() ?? known.weekInfo;
  return found?.firstDay ?? (['US', 'CA', 'MX', 'BR', 'JP', 'IN', 'IL', 'AU'].includes(known.maximize().region ?? '') ? 7 : 1);
}
/** The first day of the week that this day is in. */
export const weekStart = (day: Day, firstDay: number): Day => day - ((dateOf(day).dayOfWeek - firstDay + 7) % 7);
