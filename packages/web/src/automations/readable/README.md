# readable

What a step read and gave, in a form for people. For tests in the editor and for the history of runs.

- `lines.ts` any value as lines, with names instead of IDs. `cells.ts` when a value looks like a cell of the grid, names of records, and the names that a run knows for its IDs.
- `conditionLines.ts` what was looked for or checked, as conditions in words. `stepLines.ts` picks what fits a kind of step, and knows values that the server has shortened.
- `Given.tsx` draws it: long texts open, everything can be copied. `RecordLink.tsx` a record, as a link only if it can be opened.
- `Readable.module.css` the look of all of it.

Steps can pass on anything, so nothing here believes that a value has the form its field would have.
