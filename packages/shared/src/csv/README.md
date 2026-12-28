# csv

Reading CSV files and pasted text, the same in the browser (`packages/web/src/importing`) and in the server (`packages/server/src/moving/csv`).

| File | Job |
|---|---|
| `decode.ts` | Which encoding a file has, and bytes to text |
| `noText.ts` | `whyNoCsv`: an Excel file, a picture or anything else that is no text, with what to do instead |
| `separator.ts` | Comma, semicolon, tab or pipe, from the first rows |
| `parse.ts` | `CsvParser`: text to rows, piece by piece, and which quotation marks can't be right |
| `notes.ts` | What a person should know about those before the file is taken, in sentences |
| `names.ts` | A name for the table from the file, and one for each column |
| `writing.ts` | How a whole column writes its numbers and days ("1.234,56", "31.12.2025"), and the same as the server reads them |
| `guessTypes.ts` | Which type a column has, and whether a value fits a type |
| `changes.ts` | `ColumnChanges`: what isn't as it was once a field has taken a value (digits, line breaks, times that don't exist, capitals), one entry with a count and a few examples |

`WritingFinder`, `TypeGuess` and `EncodingFinder` take one value or piece after the other, so that a large file is never in memory as a whole.
A first line like "sep=;" is no row. Values are never trimmed, and only `readable` writes them in another way.

What can mean two things is never decided here: `isDayUnclear` and `openNumber` say that a person has to be asked. Digits in groups with nothing that makes them amounts (`192.168.100.200`, `301 234 567`) are text, because text loses nothing.
