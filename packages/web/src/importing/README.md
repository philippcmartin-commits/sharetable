# importing

Imports a CSV file into a new table or into an existing one. The dialog is `ImportDialog.tsx`; its pure logic is in the other `.ts` files and tested in `packages/web/test/importing/`.

- `ImportDialog.tsx` the dialog: file, separator, header row, columns, preview, import and report.
- `FilePicker.tsx` the file input and drop area, for one file or several, with a hint.
- `NewColumns.tsx` column name, type and take checkbox for a new table.
- `ExistingColumns.tsx` picks the table field for each file column.
- `DayOrder.tsx` asks whether the day or the month stands first, where the values don't tell. `DecimalSign.tsx` asks what a number like 52.520 means; nothing is imported without an answer. `numberMeanings.ts` both meanings in words. `useWritings.ts` how each column is read, with those choices.
- `Preview.tsx` shows the first 20 rows as a table and marks values that do not fit.
- `previewOf.ts` what stands in the preview: headings, types and the first 20 rows as the server will read them.
- `ImportProgress.tsx` progress bar, Stop button and the pause message with retry.
- `Report.tsx` the result, the reasons rows were left out, and the CSV download. `Changed.tsx` values that came in, but not quite as they are in the file.
- `useImportRun.ts` creates the table when needed, runs the batches, pauses on errors and stops.
- `leftBehind.ts` tells about an empty table when the answer to its request got lost and another one was imported into.
- `separatorNames.ts` the separators in words.
- `readFile.ts` reads the file bytes, checks the size and decodes them.
- `parsePieces.ts` feeds a large text to the parser and gives the browser a turn every 20 ms. It says which quotation marks look wrong.
- `columns.ts` column names, new-table field inputs, existing-table mapping, row padding and left-out rows.
- `sendBatches.ts` imports in batches of `MAX_BATCH`, halves refused batches and keeps refused rows.
- `sendToServer.ts` sends one batch through `call('createRecords', ...)` with text conversion and an idempotency key.
- `reportCsv.ts` writes the left-out rows as CSV with a Reason column and guards formula starts.

`packages/web/src/movingIn/files` makes a whole base of several files. It uses the picker, the columns, the order of days and the preview from here.

Rules: values from a file are never trimmed or changed. The report CSV prefixes `=`, `+`, `-`, `@`
and tab with `'` unless the text is a plain number. Numbers and dates come from `Intl` and `Temporal`.
Encoding, separator, rows, types and how a column writes its numbers and days come from `packages/shared/src/csv`, which the server uses too.
