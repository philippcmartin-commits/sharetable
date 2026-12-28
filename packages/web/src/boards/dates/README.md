# dates

What calendar and timeline have in common. Days are numbers here, counted from 1 January 1970, so that they can be compared and subtracted.

Logic without a browser, tested:

- `days.ts` days as numbers, today, where a week begins.
- `spans.ts` which days a record covers, and its new values after a move. Times keep their time of day in the time zone of the field.
- `range.ts` the filter for the records that touch some days, and for those without a date.
- `dateKeys.ts` what the keys do.

With the browser:

- `names.ts` days in words.
- `barLook.ts` the words on a bar.
- `Bar.tsx` one record from its first to its last day.
- `dateItems.ts` the same changes as with keys, as entries of a menu.
- `useDates.ts` the records of a view with their days, and saving new ones.
- `useDateDrag.ts` dragging bars, their edges, and records from the side.
- `useToday.ts` today, also after midnight.
- `Undated.tsx` the list of the records without a date.

An end at midnight belongs to the day before. A record whose end is before its start is shown on the day of the start, with a sign.
