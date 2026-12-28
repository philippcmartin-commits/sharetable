# memory

Bases and tables in use, and the changes of an open transaction on top of them. Start at `stage.ts`.

| File | Job |
|---|---|
| `stage.ts` | `Stage`: reads and changes records inside a transaction. `Recalculate`, the plug for formulas. `Signal`, an event without a change |
| `before.ts` | `Before`: the base as it was before some changes, to compare what a person saw with what they see |
| `memory.ts` | `Memory`: loads tables on first use, drops unused ones, takes over changes after the COMMIT, decides which tables a new structure leaves as they are. `Hold` keeps tables in memory |
| `schema.ts` | Tables and fields of a base without the trash |
| `tables.ts` | Reads the records of a table, or one from the trash |
| `linkRows.ts` | Rows of `links` seen from either side. The only place that knows "from" and "to" |
| `names.ts` | `CellContext` of a transaction: names of records, people and files |
| `sameCell.ts` | Are two cells equal |
| `statements.ts` | Prepared SQL, kept per database |

## Rules

- A record in memory is replaced, never changed in place. Nobody outside `Memory.commit` writes to the memory.
- Inside a transaction read through the `Stage` only. A record it returns shows later changes of the same transaction.
- `Stage` compares with the state before the transaction. Setting a cell back to its old value means: not changed.
- New records, rows of `links` and new select options are written at once, cells at the end by `records/save.ts`. Tables first read in a transaction that fails are thrown away, because they may show changes that never happened.
- After every change to tables, fields, bases or workspaces, also moving to the trash and back: `memory.schemaChanged(baseId)` after the COMMIT. `Rewrites` says which tables have other cells now and which fields are new and empty; all other tables stay in memory, because reading a large one takes long. Inside the transaction read them with `memory.inside`.
- Cells of fields in the trash stay in the database and are not in memory. Both fields of a link disappear if one is in the trash.
- Loading 50,000 records takes about half a second and blocks. Whoever can wait calls `await memory.ready(tableId)` first: it reads in pieces with breaks, together with the linked tables. A change during a break makes it give up, and then the table is read at once as before.

## Writing a recalculation

`stage.changes()` lists what changed so far with `fieldIds`, links of both sides included. For "created" and "restored" work out every computed field. Skip "deleted"; their former neighbours are in the list with the link field.
`stage.linking(field, ids)` gives the records of the field's own table that link to these. `stage.setComputed()` returns false if the value was the same, so a chain can stop there.
