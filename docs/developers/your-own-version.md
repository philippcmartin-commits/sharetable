# Your own version

How to have features of your own and still get updates. Why it is like this: [decision 023](../decisions/023-versions-and-own-changes.md).

## First choice: without changing the source

| You want | Take | Update |
|---|---|---|
| A screen of your own, for a page or beside the tables | An [extension](../extensions.md), written in the app | Nothing to do: it is kept with your data |
| Something should happen by itself | An automation, with a script if needed | Nothing to do |
| Another program works with the tables | The [API](api.md), or [MCP](../connecting-an-ai.md) for an AI | Nothing to do |

## Staying calm

Take only versions whose last number is new, for example from `0.3.1` to `0.3.2`. They repair and bring nothing new. Security repairs also come to the line before the newest one.

## Changing the source

1. Copy the project on GitHub (fork), or keep the folder in a Git repository of your own.
2. Never work on `main`. Make a branch, for example `ours`, from the version you run:

   ```bash
   git switch --create ours v0.3.1
   ```
3. Put new things into new files, and touch existing ones in as few lines as you can. The lists that everybody extends (routes, steps, screens) are made for that.
4. Each feature is one commit, with a message that says what it is for. An AI that merges later has nothing else to go by.
5. `node tools/check-all.ts` passes before you use it.

A new version comes:

```bash
git fetch --tags
git switch ours
git merge v0.4.0
```

Then `CHANGELOG.md`, conflicts, `pnpm install --frozen-lockfile --ignore-scripts`, all checks, and a try with a **copy** of your data, restored from a backup into an empty folder. Only then update the real one ([Releasing](releasing.md) builds what is installed).

## Taking one new feature

If its line in [CHANGELOG.md](../../CHANGELOG.md) names **no** step of the database, its commit can be taken alone:

```bash
git cherry-pick <commit>
```

If it names one, update to that version instead. The steps build on each other: taking step 14 without 13 leaves a database that no later version understands.

## Where error reports go

“Send an error report” writes to the address in `bugs.email` of `package.json` in the root. That is the only place. In a version for others, put in your own, or the makers of the project get reports about code that they don't know. Without `bugs`, or with something that isn't one plain address, the button is missing everywhere: in the app, in the setup and in the menu. [Decision 033](../decisions/033-error-reports.md) says what is in a report.

## Your own data in the database

Often ordinary tables of a base are enough. If a feature of yours needs a table in the database itself, it gets an **own step**.

**Never add your own file to `packages/server/src/db/migrations`.** Its number will be used by the project one day; the database would believe that this step had run, and leave it out without a word. Own steps have a folder of their own, names instead of numbers, and run after those of the project.

1. Make a file for it in `packages/server/src/db/ownSteps`, for example `orders.ts`:

   ```ts
   import type { OwnStep } from '../runOwnSteps.ts';

   export const orders: OwnStep = {
     name: 'orders',
     sql: `
       CREATE TABLE own_orders (
         id TEXT PRIMARY KEY, record_id TEXT NOT NULL, ordered_at TEXT NOT NULL
       ) STRICT;
       CREATE INDEX own_orders_by_record ON own_orders (record_id);
     `,
   };
   ```
2. Put it into the list in `packages/server/src/db/ownSteps/index.ts`: `import { orders } from './orders.ts';` and `ownSteps = [orders]`. New ones go to the end.
3. The code that reads and writes the table goes into a new file below `packages/server/src/data`, because only that folder and `db` may touch the database. An ID of a record has no foreign key, so ask the `Gate` whether the record is still there and whether this person may see it.
4. `node node_modules/vitest/vitest.mjs run packages/server/test/db` runs your list on an empty database. Then start with a copy of your data.

The rules, each checked when a step runs: only tables and indexes that begin with `own_`; no foreign key into a table of the project; no trigger, view, virtual table or `AUTOINCREMENT`; reading the tables of the project is allowed. If a step breaks one, nothing of it stays and the server doesn't start. **Never change a step that ran**, make a new one: the server refuses to start with a changed one, too.

Own tables are in every backup and come back with it. They are not in the ZIP file or snapshot of a base. A program without your step, such as the project's own, starts all the same and leaves the tables alone, so you can go back and forth.

## For an AI that does this

- Say before you begin which of the ways above you take, and why not an easier one.
- Look at `git log main..ours` to see what is own, and at `git diff v0.3.1...ours --stat` for how much.
- In a conflict, keep the project's new behaviour and put the own addition back on top. If both changed the same rule about rights or data, stop and ask.
- Never solve a conflict by deleting a test.
- An own step never becomes one of the project, and never gets a number. A step that ran stays as it is, word for word.
- At the end say what was merged, which own features you tried, and what you couldn't try.
