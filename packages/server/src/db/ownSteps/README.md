# ownSteps

For people who change their copy of ShareTable and need tables of their own in its database (decision 023). **In the project this folder stays empty**, apart from `index.ts` with an empty list, so an update never touches what you put here.

An example, from the file to the test: `docs/developers/your-own-version.md`. The rules, which `../runOwnSteps.ts` checks each time a step runs:

- A step has a **name**, not a number. The name is remembered in the table `ran_own_steps`, so a step runs once in each database.
- It only makes, changes or drops tables that begin with `own_`, and indexes on them that begin with `own_` too. It may read the tables of the project, for example to fill its own.
- It has no foreign key into a table of the project, no trigger, no view, no virtual table and no `AUTOINCREMENT`. An update would trip over them.
- Own steps run after all steps of the project, in the order of the list, each whole or not at all.
- **A step that ran is never changed.** The program then refuses to start and says so. Write a new step instead.
- A program without your step starts all the same and leaves your tables alone.
