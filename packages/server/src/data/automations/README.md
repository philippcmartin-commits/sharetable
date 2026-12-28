# automations

What the database knows about automations. The engine that uses it is `src/automation`.

| File | Job |
|---|---|
| `definitions.ts` | Listing, reading, creating, changing and ordering automations. `problemsFor`: what is missing in a draft, for this person |
| `stored.ts` | An automation as the database has it, and `saveVersion` |
| `states.ts` | Which version is live, on, off, paused, in the trash |
| `checks.ts` | `problemsOf`: everything wrong in a draft, with step and path. `definitionOf` once nothing is |
| `shapes.ts`, `fits.ts` | What a step gives to later ones, and whether an expression fits the field it is for |
| `reach.ts` | `Reach`: which tables and fields the person who builds may use |
| `uses.ts` | Which automations use a table or view, and the warnings about it. For fields: `../dependencies` |
| `scripts.ts` | Script steps in a draft: who may change them (`needScriptRight`), what is wrong with them, which names their code has in quotes |
| `mailSteps.ts` | Emails in a draft: who may change or publish them (`needMailRight`, `needRightToPublish`), and what is wrong with their receivers |
| `sent.ts` | How many receivers and people each automation had lately: the limits, and the protection against loops |
| `secrets.ts` | The rows of secrets, whose values are encrypted before they get here |
| `secretSharing.ts` | Whom a secret is shared with, and which ones somebody may use |
| `secretUses.ts` | Which script was allowed to use which secret, and by whom: asked on saving, testing, publishing and right before a script starts |
| `secretList.ts` | The secrets that somebody sees, what they may do with each, and which automations name them |
| `allowedAddresses.ts` | Special addresses that scripts of one base may reach, each host in one way of writing |
| `clicks.ts` | A click on a button of a record or of a page, from the rights to the run, and how it went |
| `history.ts` | Pages of runs, one run with everything |
| `alerts.ts` | What Owners are told about failed runs |
| `cleanUp.ts` | Once an hour: runs older than the setting `runHistoryDays` |
| `fresh.ts` | Runs and pauses nobody has been told of yet |
| `rows.ts` | `liveAutomations`: those that are switched on, with the version that runs |
| `queue.ts` | `enqueue`: the only way to add a run. Never twice for the same cause, limits against loops |
| `progress.ts` | What the runner asks: who waits, which run is next, a run starts, ends or is put back after a restart |
| `results.ts` | `saveStep` and `outputOf`: what each step got and returned. `stepsOf` for the history |
| `find.ts` | `findRecords`: the records a step looks for, by conditions or a view |
| `outputs.ts` | Records as later steps read them; where a record is that can't be found; the last name of something deleted |
| `scriptBase.ts`, `scriptRecords.ts` | The base as a script gets it when it starts; the records it asks for |
| `schedules.ts` | The next planned time of each automation with a schedule, and which ones are due |
| `reasons.ts` | Why the server switched an automation off or ended a run: stored in English, told in the language of whoever reads it |
| `inBase.ts` | One transaction with a base to read: `inBase` for a change somebody asked for, `inBaseAlone` for the matcher's own work |
| `waiting.ts` | Events the matcher has not read yet, and marking them as read |
| `members.ts` | Which records match right now, for each automation. Filling them in also sets from which event the automation counts |
| `eventDetails.ts` | What an event names only by ID: the person, the comment with its text at that time, a link that was taken away |
| `viewFilter.ts` | Which records are in a view, for triggers |

## Rules

- A draft can hold anything `automationDraftSchema` lets through. Never read a value in it without its schema (`safeParse`); what doesn't fit is a problem to show, not an error.
- Nobody builds with a table that has a record filter for them, or with a field they can't read, or can't write where a step writes. A hidden field gives the same message as one that doesn't exist. This is checked when a draft is read, published and tested, not when an automation runs: then it has its own rights (decision 015).
- Without `script.edit` a draft is only saved if every script in it is in the stored draft too, under the same ID and with the same content. Whatever saves a draft calls `needScriptRight`, also what brings one back from an older version, if that is built one day.
- The same for emails with `mail.send` (`needMailRight`), and publishing an automation with one needs it too: whoever published it answers for what it sends.
- `secrets` is only written with `inTransactionWithoutTraces`, so that an old value is gone from the file.
- A script uses what its code names: by ID surely, by a name in quotes maybe. The warning says which.
- A click checks rights and the pause in the transaction that starts the event. Its answer never names the automation.
- An alert is written in the transaction that ends the run. Tests and runs that a person stopped give none.
- An event waits for the matcher as long as it has `after`. The matcher empties it in the transaction that adds the runs.
- A run is started by events, planned times, the clock, a click, a test or "run again". Each has its own kind of `StartKey`.
- Inputs and outputs of more than `HISTORY_LENGTH` characters become `{ cut: true, length, start }` in the history. Outputs stay whole until the run is over, those of tests for good.
- Results of steps that write records are saved in the transaction of the write (`alongside` in `../records/write.ts`).
