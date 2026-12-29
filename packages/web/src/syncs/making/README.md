# syncs/making

The windows for a new sync and for changing one. Both use the same three questions.

- `draft.ts` what was chosen so far, what is still missing, and what is sent. Everything that can be tested without a screen is here.
- `zonePicks.ts` what was chosen for times whose source names no zone, `ZonesChoice.tsx` asks for it.
- `along.ts` linked tables that come along: which there are, what is still missing for them, and how links between them go. Without a screen too.
- `NewSync.tsx` the steps: `SourceStep.tsx` base and table, the three questions, `LinkedTables.tsx` after the fields if one of them is a link, `Summary.tsx` who will see what of each table. `Made.tsx` stands there afterwards, while the records come in.
- `ChangeSync.tsx` the three questions in one window. If the conditions were the reason for a pause, saving also lets the sync go on.
- `FieldsChoice.tsx`, `RecordsChoice.tsx`, `WaysChoice.tsx` the three questions. `Ways.tsx` one of a few ways with a line on each. `Making.module.css` is for all of them.

`../linking/MakeLink.tsx` brings one table along later, with the same questions, and `Made.tsx` offers it for what the tables that came along link to.

Fields that could be confidential are never chosen by themselves, and conditions that can't be read any more never silently become "all records".
