/** Day (YYYY-MM-DD) and time (HH:MM) of a moment as clocks show it in a time zone. */
export function clockOf(moment: string, timeZone: string): { day: string; time: string } | null {
  try {
    const at = Temporal.Instant.from(moment).toZonedDateTimeISO(timeZone);
    return { day: at.toPlainDate().toString(), time: at.toPlainTime().toString({ smallestUnit: 'minute' }) };
  } catch { return null; }
}
/** The moment in UTC. A time that a clock change skips becomes the one after it, and of one that comes twice the first is meant. */
export function momentOf(day: string, time: string, timeZone: string): string | null {
  try { return new Date(Temporal.PlainDateTime.from(`${day}T${time}`).toZonedDateTime(timeZone, { disambiguation: 'compatible' }).epochMilliseconds).toISOString(); } catch { return null; }
}
