/**
 * Days and instants in time zones. Days are texts like 2026-12-25, instants are milliseconds since 1970 (UTC).
 * Nothing here reads the clock; the caller passes the time in, so tests can move it.
 */
const instant = (ms: number): Temporal.Instant => Temporal.Instant.fromEpochMilliseconds(ms);

export const dayOf = (ms: number, timeZone: string): string => instant(ms).toZonedDateTimeISO(timeZone).toPlainDate().toString();
/** First moment of the day. Not always 00:00, because some zones change their clocks at midnight. */
export const startOfDay = (day: string, timeZone: string): number => Temporal.PlainDate.from(day).toZonedDateTime(timeZone).epochMilliseconds;
/** Months keep the day where possible: one month before 31 March is the last day of February. */
export const addToDay = (day: string, change: { days?: number; months?: number; years?: number }): string => Temporal.PlainDate.from(day).add(change).toString();
/** 1 is Monday, 7 is Sunday. */
export const weekdayOf = (day: string): number => Temporal.PlainDate.from(day).dayOfWeek;
export const zoned = (ms: number, timeZone: string): Temporal.ZonedDateTime => instant(ms).toZonedDateTimeISO(timeZone);
