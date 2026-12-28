# history

What automations have done: the list of runs, and one run with each of its steps.

- `History.tsx` both side by side, on small screens one of them.
- `RunList.tsx` the list. `RunHistory.ts` its data: pages, filter, and following what happens. `newest.ts` how the new answer and the rows on the screen come together. Rows only move while nobody points at them.
- `RunPage.tsx` one run: how it went, the error with a way to its step, stopping. `useRun.ts` fetches it and follows it. `looking.ts` what all of its parts need, and which steps are open.
- `StartedBy.tsx` what set it off, `startRecord.ts` the record of that.
- `RunSteps.tsx` the steps, nested like the automation. `runTree.ts` what happened at which place, entries of repeating groups, and where it went wrong.
- `AgainDialog.tsx` asks before a run is repeated, `againWords.ts` what it says.
- `runWords.ts` the words for each status, moments and durations. `Status.tsx` a status as word and picture.

Rules
- A run is drawn with `run.definition`, the version that ran. The automation can be another one today.
- Names of tables and fields are those of today. What was deleted, or can't be seen, is said so.
- What a step read and gave is drawn by `readable`.
