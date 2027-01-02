# structure

Workspaces, bases, tables, fields and views: making, changing, showing, trash. Every function takes a `StructureContext` and a `Builder` (who asks) and checks rights by itself.

| File | Job |
|---|---|
| `index.ts` | What `handlers` may use of this folder |
| `request.ts` | The checks every function starts with, free names, positions |
| `places.ts` | Workspaces and bases, with their trash |
| `tables.ts` | Tables |
| `madeTable.ts` | What to answer when a new table is asked for a second time |
| `fields.ts` | Creating and removing fields, the other side of a link |
| `updateField.ts` | Changing a field and its type, dry run |
| `checkFormula.ts` | Whether a formula would work, without saving a field |
| `settle.ts` | A request for a field as it is stored: names become IDs, everything it refers to exists and fits |
| `defaults.ts` | Default values of fields: checking, storing, what becomes of one when its field changes, who is told |
| `convert.ts` | All cells of a column as values of another type |
| `reach.ts` | What a computed field shows of other places; which access rules read a field |
| `above.ts` | The stored results above a field that changes or comes back, and whether the person may see all they read |
| `views.ts` | Views: making, changing, removing |
| `storedViews.ts` | A view as the database has it, and who may know of it |
| `order.ts` | Another order of tables, views, interfaces and pages, and the place right after something |
| `destinations.ts` | The names of all tables and interfaces that somebody may open, in all bases, for jumping to them |
| `describe.ts` | Bases, tables, fields and views as one person may see them. Bases of which they only have interfaces are in the list with their name alone |
| `shownAs.ts` | A field for somebody who gets its values but may not know where they come from: lookups on pages, numbers and charts |
| `uses.ts` | `readUses`: what would stop working if this was deleted. For a field it asks `../dependencies` |
| `trash.ts` | Listing and restoring tables, fields, views, records and automations. For interfaces and pages it asks `../pages` |
| `purge.ts` | The job that deletes old trash for good |

## Rules for this folder

- Tables and fields change through `store.structure` only. It recalculates and tells the listeners. A check may throw inside; then nothing happened.
- Whoever saves a field or view must be able to read all it draws on. A field that they can't read gives the same error as one that doesn't exist.
- Changing a field needs sight of all that its stored definition uses (`needWholeDefinition`). The answer of `describe.ts` leaves out the rest, and saving it back would remove it for everyone.
- Formulas, rollups and counts are stored once for everyone. Whatever gives a field another content, also from the trash, goes through `needAbove`.
- Only a field with a text of its own names the records (`NAMING_TYPES`), so a name never depends on another record except through a formula. A formula that has an error or would need its own result can't be chosen. Restoring from the trash can still make such a circle. It isn't refused: the formulas on it show an error until another naming field is chosen.
- Changing or removing a field that a record rule reads, also through formulas, needs `access.manage` on the table of the rule.
- Both ends of a link are made, changed, deleted and restored together, and need rights on both tables. A table takes the links to it along to the trash and back.
- A default value stands beside the field (`BaseSchema.defaults`), never in it, so that nothing that hands a field on tells it. Only `describe.ts` for the base does, to people with `schema.manage`. Changing one needs the right to edit the field and, if an access rule reads it, `access.manage`, because it decides what others write into records and who sees them.
- Changing a type or removing options rewrites the column, so it needs sight of all records. What doesn't fit is emptied and listed; `dryRun` lists it without saving.
- A change says only what changes. Name or description alone never touch type and options, and the name of a view never its settings.
- A change that loses something is refused without `acceptLoss`: values, values of records in the trash, or the link on the other side. `loses` in the answer of a dry run says so.
- Fields and views have a `revision`, a hash of what the asking person sees (`describe.ts`). A change with an `ifRevision` that isn't the current one is a `conflict`. Hidden conditions and columns are not in it, because one could try out what they are.
- A view that a running automation uses can't ask for the current user. Another filter goes through `AutomationPort.switching`, so records that are in the view because of it start nothing.
- Warnings about a field come from `../dependencies`, which says who is told what. Those about a table or a view name automations only for people who may see them. Others get a number.
- A schema change writes no events and no revisions. Nobody edited these records.
- Fields with files keep their type, because the files would be lost.
- Rows go for good only in `purge.ts`. Files of attachments follow in `data/attachments/cleanUp.ts`.
