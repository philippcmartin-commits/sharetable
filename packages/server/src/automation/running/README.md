# running

Takes runs from the queue and carries out their steps. Start at `runner.ts` (when a run starts) and `run.ts` (what happens in it).

| File | Job |
|---|---|
| `runner.ts` | `Runner`: `wake`, `recover`, `stop`, `stopRun`; how many run at once, and in which order |
| `run.ts` | `carryOut`: one step after the other, going on after a restart, the test of a single step |
| `steps.ts` | `STEPS`: one handler for each type of step, and `Doing`: what a handler can use |
| `records.ts` | Create, change, delete and find records |
| `groups.ts` | Conditions with branches, repeating groups |
| `lists.ts` | Sort a list |
| `scriptStep.ts`, `scripts.ts` | The step "run script"; `ScriptRunner`, which `src/automation/scripts` fills |
| `mailStep.ts`, `receivers.ts` | The step "send an email": limits, who gets it, the letter. `Sending`: what a step that tells somebody has to ask |
| `noticeStep.ts`, `origins.ts` | The step "notify people", and where each value in its text is from |
| `marked.ts` | A text with values, in pieces: what was typed and what is a value. Marks count only in what was typed |
| `values.ts` | `evaluate`: an `Expression` becomes a value; the functions |
| `text.ts` | Values as text, lists taken apart |
| `given.ts` | A value brought into the form a field or a condition needs |
| `conditions.ts` | Conditions of branches and of "find records" |
| `failures.ts` | Errors in words for people |
| `turns.ts` | `SharedTurns`: breaks that all runs share |

## How to use it

One `Runner` for each server. `recover()` once at the start, `wake()` after every commit that added runs (also from inside a request), `await stop()` before the database closes.

## Rules

- A write and the result of its step are saved in one transaction. A handler that writes passes `doing.save` on to the data layer and returns `saved: true`.
- `doing.input` is set before anything can fail, so the history shows what the step tried.
- After a restart a step with a result is not done again. A step without one starts from the beginning, so whatever is not in the transaction must be harmless when it happens twice. Scripts are not: `doing.begin` marks them right before their code starts, and they are never repeated by themselves. One that still waits for its turn is not marked and starts after the restart.
- `doing.showConsole` saves what a script has written so far and tells the screens.
- The path of a step is its place: `stpLoop/3/stpA` is step A for the fourth item, `stpChoice/stpB` is step B in a branch.
- A step that sends something only puts it into the queue, in the transaction with its result (decision 029). Never talk to a mail server from here.
- An error never repeats a value of a record, because people read it who may not see that record.
- What is thrown as `StepFailure` or `AppError` is shown to people. Everything else goes to `onError`, and people read a general sentence.
- Ask `turns.due()` in long work. Never use breaks of your own, or several runs together take too long.

## How we read the requirement where it leaves room

- **An option that doesn't exist** fails the step. A person who types it in a cell gets a new one, an automation doesn't: a wrong text would fill the field with options.
- **An empty right side** of a condition matches nothing, also with "is not". Use "is empty" to look for empty ones.
- **Records and people** in conditions are compared by ID, options also by name.
- **A run that waits** while its automation is switched off still runs, with the version it was started with. If the automation or the base is in the trash, it fails and says so.

Speed: `packages/server/test/automations/measureRunning.ts`.
