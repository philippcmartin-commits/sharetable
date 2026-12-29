# syncs

A table of one base (the source) kept as a table in another one (the copy). Decision 020. What runs when is in `../../syncs`; here is what one step reads and writes.

| File | Job |
|---|---|
| `rows.ts` | `Sync`, `SyncField` and `End`: reading and writing the tables `syncs` and `sync_fields` |
| `pairs.ts` | Which record belongs to which, and the fingerprint of each field from the last time both were equal |
| `shapes.ts` | How a field goes along (`SyncHow`), and what its copy looks like |
| `values.ts` | `Values`: a cell of either side as a text that can be compared, and as a value for the other side |
| `compare.ts` | `Comparison`: what has to happen on which side. Changes nothing |
| `apply.ts` | `bring`: saves that in one base, with the fingerprints, in one transaction |
| `files.ts` | Files of their own for the other side: rows inside the transaction, contents after it |
| `looks.ts` | Which records to look at: events, what the clock changed, or all of them |
| `work.ts` | What a round needs around that: obstacles, a comparison of everything, notes about pairs |
| `origins.ts` | Who and what a change came from, and through how many syncs |
| `nextShapes.ts` | What will become of each field: asked for the rights before, and done by `shapeChanges.ts` |
| `shapeChanges.ts` | Type and options follow the source, new options go back, fields are released |
| `openChanges.ts` | `OpenChanges`: what people changed in the copy and the source doesn't have yet, before a field gets another type |
| `making.ts` | Making, changing, pausing, taking over and ending a sync |
| `zones.ts` | In which zone the copy shows times whose source names none: what is still to be asked, and the answer written into the source (decision 035) |
| `rights.ts` | `lacksOf`: what a person is missing for a sync. `offerOf`: what a table offers to them |
| `limits.ts` | What nobody may change in a copy, Owners neither |
| `places.ts` | The other side by name, only for people who can open it |
| `views.ts` | A sync and its log as one person may see them |
| `news.ts` | What the inbox says: a sync rests, records left the copy |
| `names` | Links of the copy's base that follow names of the source |
| `log.ts` | What a sync did, the newest 1000 entries |
| `uses.ts` | `syncUsesOf`: how syncs use a table or a field. `syncWarnings` and `followWarnings`: the same as words, before it is deleted or changed |

## Rules

- Change and fingerprint are saved together. That is what makes a round safe to repeat, to break off and to start late. Never save one without the other.
- Events only say which record to look at, never what to write. So one that is missed, doubled or out of order does no harm. Whoever deletes events says so with `noteLostEvents`; whoever changes cells without events, with `noteStructure`.
- First the source gets what people changed in the copy, then the copy gets what still differs. Where both changed, the source wins and the log names record and field, never a value.
- `checkSynced` is the last word for every change of records and runs in every transaction. The access service (`../../access/table.ts`) says the same earlier and in better words, so screens can show it. A new door needs nothing of its own.
- A sync that rests gets nothing, whoever does the work. Use `workingBeside` for whatever writes into the copy of a neighbour; `syncsBeside` is only for reading and for ending. A link whose other end belongs to one that rests waits (`isHeld`), and is compared when that one goes on.
- Rights are asked with `wishOf`, which says how each field goes along from now on. The stored way (`SyncField.how`) is the one until now, and too little: a type changes before its values come.
- Every write says through how many syncs it came. Whoever adds a way to look at a record gives its `Cause` along, or a circle through it has no end.
- Whoever empties or rewrites a synced field asks `OpenChanges` first: each change of people is either carried over or named in the log and in the history.
- `seen_seq` moves only when all events up to it are dealt with, in a comparison at its end. `OpenChanges` relies on it to tell whether the source was edited too.
- A paused sync keeps its limits. Otherwise it would undo in silence what people did meanwhile.
- `syncUsesOf` asks for nobody's rights. Whoever shows its answer leaves out what the person can't open, and names the other side with `placeFor`.
- A text for people of one base never has a name, ID or number from the other one, unless `placeFor` gave it. That holds for errors, log, inbox and history.
- A record that left the copy is in the trash there with its last values, until the trash is emptied.
- The source has no foreign key in the database, because its table can be deleted for good while the copy stays.
- A snapshot, a ZIP file and a duplicate leave the sync behind. `../moving/pack/describe.ts` says so in the report.
