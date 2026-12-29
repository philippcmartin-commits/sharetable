# 020 Syncs between bases

A sync keeps a table of one base (the **source**) in another base (the **copy**), in this installation. Changes arrive within a second. It goes one way, or both ways: then people edit the copy and the source changes too.

**The copy is a new table.** So every copy has exactly one source, and copies of copies form a tree. The people of the copy can add fields of their own beside the synced ones, views, rules, automations. Those stay theirs and never go back.

**Whose rights.** A sync shows data to people whom the rules of the source don't know. So whoever makes one needs, on the source table: `access.manage` and `export`, sight of all its records and of every chosen field in full. For both ways also: editing each field that goes back, and creating and deleting if the sync may do that. On the base of the copy: `schema.manage`, and `access.manage` too, because the copy begins with the roles of that base.
- This person is the **keeper**. Every round asks their rights again, and for each field as it goes along from now on: a text that became a lookup, or a link that will be names, has to be seen in full before its type or a value is written, also for the syncs beside it that change with it. Whoever adds a field to somebody else's sync is asked the same, by the syncs of the keeper. If anything is missing, the sync pauses and says so to the people who manage access in both bases; nothing is deleted. Whoever has the same rights can take it over.
- A sync that is paused gets nothing from the source by any way, also not from a sync beside it with the same keeper and the same two bases. Those only work together while both are on; before one does anything for the others, their rights are asked too. A link between the two waits until both go on.
- In the copy, people need the rights of the copy. What they change goes to the source with the rights of the keeper, and only in the fields, and only the kinds of change, that the sync allows. Field and record rules of the copy hold there as in every table.
- People of the copy learn the name of the source table and base only if they can open it. Otherwise it is "another base".

**What goes along.** Chosen fields and, if wanted, only records that match conditions (without "current user", as in rules). The conditions belong to the sync, not to a view. A new field in the source is never taken along by itself, because it could be confidential.

| Field in the source | In the copy |
|---|---|
| Text, numbers, dates, choices, checkbox, address fields, people | the same type; can go back |
| Links | a link if the linked table is synced from the same base into the same base, by the same keeper; then it can go back. Otherwise the names as text, read only |
| Formula, rollup, lookup, count, created, modified, number | the value, read only; a time in the zone of the source |
| Files | the same files, stored once if the disk can; can go back |
| Button | left out |

Type and options of a synced field follow the source and can't be changed in the copy; its name and place can. Fields with a time show the zone of the source, or the one that somebody chose for this sync (decision 035). If people changed a value in the copy that the source doesn't have yet when a field gets another type, the value goes along as one of the new type. Where it doesn't fit without a loss, or the source changed as well, or the history no longer says whether it did, the source wins as in every conflict. An option that somebody adds in the copy goes back only if the keeper may change the source's structure and the sync allows it.

**How it works.** Events only say *which* records to look at. For each pair of records the sync remembers a fingerprint of every synced field from the last time both were equal. Comparing the three tells who changed something, so a round can be repeated, broken off and started late without doing anything twice:
- only one side changed: the other gets it;
- both changed to different values: **the source wins**, and the log of the sync names record and field. The value that lost stands in the history of the copy.
- a link has two ends: if one of them goes back, a change at the other end isn't undone.

The change and the new fingerprint are saved in one transaction. If events are gone already (a long pause, a restore), all records are compared once, in pieces.

**Circles.** The copies form a tree, but what people build on them doesn't have to: a formula in the base of the copy uses what a sync brought, a second sync takes its result back, and there it changes what the first one takes. If that never comes to rest, nothing would end it. So each change says through how many syncs it has come (`Cause.sync.passes`).
- After 30 a sync doesn't write any more but pauses, says why, and says what to look for. That is more than any honest chain has: 30 copies of copies, or 15 bases there and back.
- Only what would really change something counts. Two sides that are equal have come to rest, so a sync in both directions never gets there by itself.
- Of several changes of one record, the one that came the shortest way counts. In a circle that number grows as well, because every change comes from one before it. Something new begins at one, so quick work on both sides is no circle.
- The number stands in the history, so it survives a restart, and a comparison of everything looks there too. When somebody lets the sync go on, it counts from the start again.

**Records come and go.** New, or matching now: appears. Deleted, or not matching any more: goes to the trash of the copy and comes back from there with the people's own fields. With both ways and "may create": a new record of the copy is made in the source; if it doesn't match the conditions, it stays in the source, and the person is told that it left the copy. With "may delete": deleting in the copy moves the source's record to the trash. Without it, deleting in the copy is refused, as creating is.

**Linked tables come along with one click.** Whoever takes a link along is asked for each table it leads to: only the names, or the table too, with fields, conditions and ways of its own. All syncs are made in one transaction or none, and the rights are asked for each. It goes one level far, and only for tables that a chosen link leads to; what those link to is offered again afterwards. Nobody gets a whole base by surprise.
- The same later: in the menu of a field with names, "Make it a real link". It stays the same field, and views and automations keep it. Only the keeper can do it, because a link needs two syncs of one person.
- A record that somebody makes through a link of the copy is made in the source first if its sync may create, whichever of the two syncs works first. If it may not, the picker says why.

**Links of one's own** in a copy are ordinary ones, to any table of the base. Lookups and rollups go over them, and nothing of it reaches the source.

**Names linked to a table here.** For a field with names, a second field can be made: a link of one's own that follows the names. It never goes back. It follows in the rounds of the sync, with the rights of the keeper, who has to see all records of that table and may edit the link, and make records there if names may do so. If one is missing, the sync pauses. The table gets the names, so everybody who can open it sees them; the window says so.
- **By record, not by name.** For each linked record of the source it is written down which record here it stands for. At first that is the one whose first field says the same (without spaces around it, else exactly). If there is none, one is made, if that was wanted.
- **Several here have the name:** none is linked, and the log says so once. Guessing would be wrong in silence. It is looked for again when one of them gets another name or goes.
- **The record here takes only one link,** and another record has it: that one keeps it, and the log says so once. When it is free, the next one gets it.
- **Only names that changed** are looked for again, the one before and the one after. The sync keeps a list of the names there for that (`sync_names_records`). The records behind them wait in `sync_looks` like everything else, so a name that thousands use makes nobody wait.
- **The name changes in the source:** the link stays on the same record. One that the sync made and that still has the old name gets the new one. Records of people are never renamed.
- **Two in the source have the same name:** they stand for one record here, until one of them is called something else.
- **Somebody deletes the record here:** it isn't made again. It is linked again when it comes back from the trash, or when somebody makes one with that name.
- **Links of people:** one that somebody adds stays. One that they take away stays away until the name leaves the record of the source and comes back. A link that was there before its name came stays when the name goes. Records are never deleted.
- New records only in a table whose first field is a text and that is no copy itself: otherwise names could reach the source of another sync.
- It ends, and leaves an ordinary link with all it has, when somebody stops it, when the sync ends, when the names become a real link, and when the field gets another type. While the link or its table is in the trash it waits.

**Automations** see changes of a sync like others. `Cause` gets `via: 'sync'` with the sync, and keeps the person and the chain of automations, so that the limit against loops counts across bases. If it began with an answer to a form by somebody without an account, that stays known too, without a name: strangers can only use up half of the emails of a day, also behind a sync. History says "through the sync".

**Around it.** A snapshot, a ZIP file, a duplicate and a restored base have the table as an ordinary one, and the report says so. If the source table or base is deleted, the sync pauses; ending a sync leaves an ordinary table. A field deleted in the source becomes an ordinary one in the copy. A sync never crosses installations.

**Not in it:** joining several sources in one copy, services outside, comments and history.
