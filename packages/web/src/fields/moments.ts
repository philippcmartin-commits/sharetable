/** Day (YYYY-MM-DD) and time (HH:MM) of a moment as clocks show it in a time zone. */
export function clockOf(moment: string, timeZone: string): { day: string; time: string } | null {
  try {
    const at = Temporal.Instant.from(moment).toZonedDateTimeISO(timeZone);
    return { day: at.toPlainDate().toString(), time: at.toPlainTime().toString({ smallestUnit: 'minute' }) };
  } catch { return null; }
}
/**
 * The moment in UTC. A time that a clock change skips becomes the one after it, and of one that comes twice the first is meant, unless `old`, the moment that is
 * changed, is in the second round: then it stays there.
 */
export function momentOf(day: string, time: string, timeZone: string, old: string | null = null): string | null {
  try {
    const wanted = Temporal.PlainDateTime.from(`${day}T${time}`);
    const second = wanted.toZonedDateTime(timeZone, { disambiguation: 'later' });
    const isSecond = old !== null && Temporal.Instant.from(old).toZonedDateTimeISO(timeZone).offset === second.offset;
    return new Date((isSecond ? second : wanted.toZonedDateTime(timeZone)).epochMilliseconds).toISOString();
  } catch { return null; }
}
/** "New York" for "America/New_York". */
export const placeOf = (zone: string): string => zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone;
