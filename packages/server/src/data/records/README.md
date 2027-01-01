# records

Every change of a record. Start at `write.ts` (what others call) and `store.ts` (the order inside a transaction).

| File | Job |
|---|---|
| `write.ts` | `createRecords`, `updateRecords`, `updateFrom`, `upsertRecords`, `updateAdding`, `createOnce`, `duplicateRecords`, `linkNewRecords`, `deleteRecords`, `restoreRecords` |
| `store.ts` | `RecordStore`: transaction, recalculation, listeners after the COMMIT. `Commit` is what they get |
| `idempotency.ts` | A repeated request with the same key through the same door changes nothing: `once` for records, `onceWithin` for a comment or a form, `onceAlongside` for a table |
| `request.ts` | First checks: reading access, table, permission |
| `attached.ts` | `readAttached`, `writeAttached`: for comments and files, which hang on a record |
| `create.ts`, `update.ts`, `upsert.ts`, `remove.ts` | One request each, inside an open transaction (`createIn`, `updateIn`, ...) |
| `duplicate.ts` | Copies of records, `duplicateIn`: what the person could write into them, files with a content of their own |
| `linkNew.ts` | Records made from their name alone and linked in one go, `linkNewIn` |
| `adding.ts` | For steps of automations: adding to links and lists (`updateAddingIn`), and a record that is only created once for its key (`createOnceIn`) |
| `defaults.ts` | What a new record begins with in the fields that nobody sent |
| `values.ts` | Sent values into cells: field access, conversion, people, files, hidden links |
| `sight.ts` | Which records the person sees, as rows and as links, and which ones a link field of a page takes |
| `textLookups.ts` | People and records by name |
| `options.ts` | Adds missing select options |
| `revisions.ts` | `ifRevision` |
| `links.ts` | `setLinks`, the one function that changes who is linked to whom |
| `button.ts` | Whether the condition of a button of a page fits a record |
| `trash.ts` | Links when records go to the trash and come back |
| `order.ts` | Keeps links the person can't see in their place |
| `modified.ts` | "Last modified" of records and watching fields |
| `save.ts` | Writes the records |
| `events.ts` | Builds and writes the events |
| `oldEvents.ts` | The hourly job that shortens the history |
| `structure.ts` | What happens around a change of tables and fields: result types, recalculation |

## Rules

- Reading without a transaction: `store.read(tableId, work)`. What a person gets to see is in `../query`.
- `store.transaction(baseId, cause, work, finish)` is the only way in. `finish` can save something of its own in the same transaction, for example the result of an automation step. Several `...In` calls fit into one transaction and give one event per record.
- Hidden and missing answer the same. An error has the place in the request and never a value.
- "This field is already used" (`conflict`) is the one hint at a hidden record, as decision 002 wants it.
- Only what a person or automation changed counts for "last modified". A link made from the other side counts for both records; trash, restoring and recalculation don't.
- Default values are written in `addRecord` and nowhere else, so whatever makes a record gets them: the app, tokens, forms, automations, scripts. What unpacks a base or brings back a record doesn't go through it. They ask no rights and never answer with an error.
- Events list every field that differs, also created, modified and number. A deleted or restored record lists only what changed besides, for example a recalculated formula. `linkedNameChanged` has no changes and no new revision. Nor has a result that changes with the time or with a person's name (`clock`).
- Something that happens at a record without changing it, such as a comment, is a `Signal` on the `Stage` and becomes an event with the same revision. Changing, resolving or taking away a comment or reaction is only in `Commit.withdrawn`, because no automation may start on it.
- People who are newly in a field for people are told in the same transaction (`../notifications/assigned.ts`). `Commit.told` has everyone who got a notification.
- A cell in the request that names both sides of the same links within one table: the later field wins.
- Names in converted text mean the names from before the request.

Speed: `packages/server/test/records/measure.ts`.
