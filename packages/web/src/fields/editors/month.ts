/** The days of a month in weeks, Monday first, filled up with days of the months around it. */
export function weeksOf(month: Temporal.PlainYearMonth): Temporal.PlainDate[][] {
  const first = month.toPlainDate({ day: 1 });
  const start = first.subtract({ days: first.dayOfWeek - 1 });
  const weeks = Math.ceil((first.dayOfWeek - 1 + month.daysInMonth) / 7);
  return Array.from({ length: weeks }, (_, week) => Array.from({ length: 7 }, (__, day) => start.add({ days: week * 7 + day })));
}
/** Where a key goes in the calendar. null: nowhere. */
export function dayAfterKey(day: Temporal.PlainDate, key: string, withShift = false): Temporal.PlainDate | null {
  switch (key) {
    case 'ArrowLeft': return day.subtract({ days: 1 });
    case 'ArrowRight': return day.add({ days: 1 });
    case 'ArrowUp': return day.subtract({ weeks: 1 });
    case 'ArrowDown': return day.add({ weeks: 1 });
    case 'Home': return day.subtract({ days: day.dayOfWeek - 1 });
    case 'End': return day.add({ days: 7 - day.dayOfWeek });
    case 'PageUp': return day.subtract(withShift ? { years: 1 } : { months: 1 });
    case 'PageDown': return day.add(withShift ? { years: 1 } : { months: 1 });
    default: return null;
  }
}
