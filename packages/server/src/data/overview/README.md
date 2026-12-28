# overview

What the page "Overview" shows: how much lies in which base, and what happens there. Decides nothing about rights: `handlers/overview.ts` says which bases somebody sees whole.

- `counts.ts` `OverviewCounts`, one for the server: counts when somebody asks and the last count is too old, never twice at once, and says at once what is known.
- `content.ts` records, trash, bytes and files of every table, and `inPieces`, which reads a table of the database in pieces.
- `activity.ts` changes and comments by day, table and person. Reads each event once and keeps the numbers.
- `runs.ts` runs of automations and how many failed.
- `places.ts` all bases that are not in the trash.
- `describe.ts` puts it together for one base, with the names.

Nothing here is stored. After a start the first question counts everything: about 3 seconds for 200,000 records and 500,000 events, in pieces of about 20 ms, so nobody waits. `packages/server/test/overview/measure.ts` measures it again.
Bytes are those of the cells and of what was worked out from them, not of history, links and indexes.
