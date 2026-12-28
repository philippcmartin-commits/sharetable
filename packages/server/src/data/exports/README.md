# exports

CSV files of a table or view, made for one person. Start at `exports.ts`. The content is in `../files` in a folder of its own, the row in `exports`.

| File | Job |
|---|---|
| `exports.ts` | `Exports`: starts, writes and finishes exports, with their limits. One for the whole server |
| `writer.ts` | The lines of the file, in parts |
| `values.ts` | One cell in the file |
| `shown.ts` | The same as the screen shows it, in a language |
| `rights.ts` | Who may export, and `rightsOn`: whether someone still sees the same |
| `rows.ts` | The table `exports` |
| `read.ts` | `readExportState`, and `readExport` for the download |
| `cleanUp.ts` | `removeOldExports`, the hourly job. How long a file stays is the setting `exportHours` (`packages/shared/src/api/settings.ts`). `recoverExports` for the start of the server |

## Rules

- The file has what `queryRecords` would give the same person, without buttons. Which records and in which order is decided once at the start. Each record is read and checked again when its line is written.
- **If the rules change, the export ends.** Lines already written can't be taken back, so a changed role, field rule or record rule makes a running export fail (`changed`) and a finished one unknown. A running one also fails when a column becomes another type. `rightsOn` compares rules, not data: a record that is hidden later stays in a file that was finished before.
- An export belongs to the door it was made through: through another page, or the base, it is unknown. A file from a page is named after the page, never after its table.
- That also happens when someone gets more rights than before. Making the file again is simpler than deciding what is "more".
- `finished` runs in the transaction that makes the export ready. So there is no file to download without its entry in the audit log.
- A person keeps the 10 newest exports. Starting another one removes the oldest.
- Exports and attachments share `storageMaxGb`, also while they are being written (`../files/storage.ts`).

## Format

- UTF-8 with a mark at the start, CRLF, and commas or semicolons. Excel opens such a file with a double click only if the separator is that of its region, so the app suggests the one that fits the language: semicolons in German and French.
- With `asShown` numbers and days are as on the screen in the language of the request, "1234,50 €" and rounded, only without signs that part thousands (`shown.ts`). Excel with a German region reads that as a number, and would take a plain 12.5 for a date. Without `asShown`:
- **Numbers are plain values, not what the screen shows:** all stored digits, a point, no currency sign, no separators, never `1e-7`. "€1.50" would arrive in Excel as text, and rounded numbers could not be imported again. Percent keeps its sign (`12.5%`), because both Excel and our import read it as 0.125. Durations show seconds if there are any, also where the field shows only minutes.
- Everything else is `cellText`: names of options, people, files and linked records, dates in the format and time zone of the field.
- Texts that a spreadsheet program would run get an apostrophe in front, unless `markFormulas` is off. That includes negative durations. An import of our own files has to take it away again.

Speed: `packages/server/test/exports/measure.ts`.
