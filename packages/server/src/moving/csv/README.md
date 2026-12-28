# csv

Several CSV files become one parcel. How a single file is read stands in `packages/shared/src/csv`, because the app does the same in the browser. Start at `look.ts`.

| File | Job |
|---|---|
| `read.ts` | A file in pieces: its encoding, its separator, its rows |
| `look.ts` | Goes through the whole file twice: how it is written, then the type of each column |
| `links.ts` | Columns whose values are the names of another file's records |
| `plan.ts` | What the person has chosen, checked against the files |
| `cells.ts` | A value becomes what is stored, or an entry in the report with its row. What arrives in another form is one entry for each column and reason |
| `write.ts` | Writes the parcel: choices and names first, then the records |

Without an answer from a person (a start without `tables`), columns with numbers like `52.520` or days like `01/02/2026` stay text, and the report says so. `notes` of a file, such as a quotation mark that never closes, are shown before the start and stand in the report too.

Links are only offered (from 90 % of the values on) and never made without a yes. A name that several records have leads to none of them.
