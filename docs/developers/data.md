# Data

Everything lies in one folder, the data folder. ARCHITECTURE.md lists what is in it. The database is one SQLite file, `sharetable.db`; all tables and columns are in the [reference](reference/database.md).

## How it is meant

- **A record is one row** in `records`, with its cells as JSON under the IDs of the fields. Not one SQL table for each table that people make: that way fields can be added, changed and brought back without rebuilding anything (decision 001).
- **Links** are rows of their own in both directions, so neither side can forget the other.
- **Computed cells** are stored like others and worked out again in the transaction of whatever changed them. The graph is built in `packages/server/src/data/calculation`.
- **An open table is in memory.** Filters and sorting run in code, not in SQL. `packages/server/src/data/memory` keeps it in step with the file.
- **Every change writes an event** with the old and new values. History, live updates and automations all read these.
- **Deleting** moves things to the trash. A job deletes them for good after the time in the settings.

## Rules

- Only `packages/server/src/db` and `packages/server/src/data` touch the database. `tools/check-borders.ts` watches it.
- Records are changed through `store.transaction` and read through a `Gate`. There is no third way, not for tests either.
- Values are bound with `?`. Names of tables and columns are constants.
- Stored references are IDs.

## Looking into it

Stop the server first, or work on a copy: the file is locked while it runs. Never write into it with another program. The server keeps open tables in memory and wouldn't notice, and computed cells, links and history would no longer fit.

## Steps of the database

A change to what is stored is a new file in `packages/server/src/db/migrations` with the next number, and a line in its `index.ts`. At the start, `migrate` in `packages/server/src/db/open.ts` runs what is missing, each step whole or not at all.

- **Never change a step that was released.** Databases have run it already.
- A step has to work on a full database, not only on an empty one. Rebuilding a table: make the new one, copy, drop, rename, as in `packages/server/src/db/migrations/0010-duplicating.ts`.
- Name it in `CHANGELOG.md`, as "(step 14)" at the end of the line that needs it. `tools/check-docs.ts` misses it otherwise.
- Changes of your own that are not meant for the project don't belong there. They are own steps: `packages/server/src/db/ownSteps`, with names instead of numbers, only for tables that begin with `own_`, run by `packages/server/src/db/runOwnSteps.ts` after those of the project. How: [Your own version](your-own-version.md#your-own-data-in-the-database).
- Then write the reference anew: `node tools/build/reference.ts`.
