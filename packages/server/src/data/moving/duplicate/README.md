# duplicate

A copy of a table or of a field inside its base, with the values of one moment. `../moving.ts` starts both.

| File | Job |
|---|---|
| `table.ts` | `duplicateTable`: builds the copy in an arriving base, and one last transaction moves it over. `settleResults` afterwards |
| `field.ts` | `duplicateField`: writes the values under a field that is arriving, and one last transaction shows it. Takes away what didn't arrive |
| `rights.ts` | Who may copy, and the rules and roles that the copy gets |
| `records.ts` | Rows with cells and results, in pieces. What one cell and one default value are in the copy |
| `links.ts` | The rows of a link field become those of another |
| `results.ts` | In which results the IDs are the table's own, so that they get new ones |
| `files.ts` | Attachments: a row for each, the content once if the disk can do that |

- **Nobody finds a copy before its rules are there.** Names, position, the other sides of links, views, rules and roles are all saved in the transaction that opens it, and `need` is asked in it once more. The rules are those of that moment, not those of the beginning.
- A table stays in an arriving base until then, so `removeArriving` cleans up. A field has to be in its real table, because its values are: it has `fields.arriving = 1` and a trash mark, and `removeArrivingField` cleans up.
- Values and results are read from a `StillBase`, which shows one moment. Other tables may change meanwhile, so a table with results gets `tables.unsettled = 1`, and everything is worked out once more when it is there, also after a new start.
- Nothing here writes to `events`: no history, automation or notification comes from a copy.
