# records

Records of one table, with their files and comments. Start at `table.ts`.

| File | Job |
|---|---|
| `table.ts` | `readTable`: page by page into the file of the table, again from the beginning if the list has expired |
| `cells.ts` | One record: what each cell is here |
| `plain.ts` | A value as people see it, for texts and for the comparison |
| `files.ts` | `Files`: four at a time, each once, with size and checksum |
| `comments.ts` | Comments with authors, answers and mentions |
| `people.ts` | `People`: everybody whom cells and comments name |

- An empty cell and a box that isn't ticked are missing in the answer of Airtable. That is no error.
- Results of formulas, rollups and lookups go into `shown`, never into a cell. `shown` is there even if all of them were empty, so that they are compared. If a field became a text, its last value is the cell.
- Comments cost one request for each record that has some. The page says how many each has.
