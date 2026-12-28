# automation

Starts automations and runs them (decisions 004 and 015). What an automation is stands in `packages/shared/src/automation`, what the database keeps in `src/data/automations`.

| File or folder | Job |
|---|---|
| `service.ts` | `AutomationService`: the only thing others talk to. Connects matching, schedules and the runner, and tells screens |
| `publishing.ts` | Publishing, switching, removing |
| `asked.ts` | What a person starts by hand: tests, and a run once more |
| `toMe.ts` | The email of a test, sent to whoever asks for it and to nobody else |
| `secrets.ts` | Secrets of a base, encrypted: making, replacing, removing, sharing, allowing and stopping their use. `scriptAccess`: their values and the allowed addresses, for a script that is about to start |
| `matching` | Which events start which automations, membership in conditions and views, and what only the clock changes |
| `running` | Takes runs from the queue and carries out their steps |
| `scripts` | Runs the code of a script step in a process of its own, and `fetch` for it |
| `schedule` | When a schedule is due, also around a change of the clocks and after a sleep: `times.ts` works out the times, `rounds.ts` starts what is due and plans again |

## Rules

- A commit wakes the matcher only if one of its events waits for it. Every other save ends there and costs nothing more.
- What a request only sets off (rounds, the timer, runs) is saved apart from it (`inBaseAlone`, `apart`). What the person asked for is saved with its entry in the audit log.
- `finish` comes before every change of tables and fields, so events are read with the structure they were made in.
- Await `store.memory.ready(tableId)` before a large read that can wait, outside of the transaction. Read again what was read before it.
- No SQL here. Everything is stored through `src/data`.
- The time always comes from outside (`store.nowMs`), so tests can move it.
- A new trigger or step is an entry in a table with one handler, never an `if` in the engine.
