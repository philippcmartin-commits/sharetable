# syncs

Syncs between bases as people see them. What they are and why: `docs/decisions/020-syncs-between-bases.md`. The server decides everything, `packages/server/src/syncs`.

Everywhere in the app, so small and without requests:

- `signs.ts` the signs at a table and its fields, which `SignAt.tsx` draws, and why something can't be changed here, in words. `whatIsOpen.ts` says what people can do in a copy; it is apart because the page of a form loads the signs too.
- `SyncButton.tsx` "Synced" beside the name of the view: where the table comes from and what can be changed.
- `SyncNotice.tsx` the line above a copy that is paused, or whose records are still coming in.
- `FixedType.tsx` in place of the choice of a type, for a field that comes from another base.

The page `/app…/syncs`, for people who manage access. With a table in the address only the syncs of that table:

- `Syncs.tsx` the lists in both directions. `syncList.ts` fetches them, every second while records come in.
- `SyncCard.tsx` one sync: how it is, whose rights it uses. `SyncActions.tsx` what can be done about it, `TakeOver.tsx` and `tied.ts` which others come with it.
- `ZonesNotice.tsx` asks in which time zone the copy shows times whose source names none.
- `SyncContents.tsx` its fields and records. `SyncLog.tsx` what happened, `logTexts.ts` the sentences.
- `Filling.tsx` how far it is. `Missing.tsx` which rights somebody lacks, and who can help.
- `words.ts` names of rights and ways. `pauses.ts` why a sync rests and what to do.
- `otherBase.ts` reads the base on the other side.

`making` has the windows for a new sync and for changing one. `linking` has those for links in a copy.

Rules

- `source` or `copy` can be null: this person can't open that side. Then say "another base" and nothing more, also not that there is something to see.
- Texts are whole sentences or phrases, never put together from parts, so that they can be translated.
- A picture never stands without words, and a colour never says something alone.
