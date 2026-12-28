# matching

Decides which events start which automations (decision 004). Start at `matcher.ts`; what each trigger asks is in `triggers.ts`.

| File | Job |
|---|---|
| `matcher.ts` | `Matcher`: `round`, `clockRound`, `switching`, `finish`, `usingView`, `onCommit`. Transactions, slices, and what was checked last |
| `session.ts` | `Session`: the work inside one transaction on one base. Reads events, fills members, compares with the clock |
| `triggers.ts` | A table with one entry for each kind of trigger |
| `conditions.ts` | `Conditions`: does a record fit. What an answer rests on, and whether midnight changes it |
| `moments.ts` | `Moment`: the record right after an event, right before it, or now |
| `snapshot.ts` | What a run gets of the record that started it |

## Rules

- An event is judged by what stands in it, also "today": the day on which it happened. The live record counts only when members are filled in and when time has passed. Names of people and options are the ones of now.
- Members change in the transaction that adds the run and marks the event as read. So after a crash nothing is lost and nothing starts twice.
- Whoever changes what a condition rests on lets the matcher read the waiting events first: `switching` for automations and views, `finish` before a change of tables and fields. `onCommit` then fills in the members again, only for the automations it concerns.
- Nothing starts with a view that is personal, a form, in the trash, or asks for the current user.
- "Cell value changed" never starts for a new record. If a calculated value before was too long to be kept (`tooLong`), a condition on the value before doesn't match.
- A transaction can't be interrupted, so `switching` and `onCommit` make others wait while a large table is filled in. `round` and `clockRound` work in slices.

Speed: `packages/server/test/automations/measure.ts`.
