# syncs/names

A link in a copy that belongs to the copy's base and follows the names in one of the synced fields. Why it does what: decision 020, "Names linked to a table here".

| File | Job |
|---|---|
| `rows.ts` | `NamesRule`: which link follows what. For each linked record of the source its record here (`Target`), and what was done in each record of the copy (`NameLink`) |
| `follow.ts` | `followNames`: brings the links to what the source says, in one transaction with the notes. `partsOf`: whether it still can |
| `list.ts` | The names of all records there, as the sync knows them |
| `nameKey.ts` | A name as it is compared |
| `again.ts` | When to look once more: a name there changed (`keepUp`, `askRecords`), something came back from the trash, or it is over |
| `making.ts` | `linkNames`: the link, with its table if that is new |

Rules

- The list is brought up to date in the same piece before any name is looked for. A list that is behind would make a record twice.
- Only the base of the copy is written to. The source is only read.
- Rights are asked before (`mayFollow` and `mayLinkNames` in `../rights.ts`), never here.
- Twice the same does nothing the second time. Whoever adds a case writes a test that compares everything afterwards and counts the events.
- What people did comes first: `#bring` looks at that before it changes anything.
