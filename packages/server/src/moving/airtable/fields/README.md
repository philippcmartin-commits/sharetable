# fields

One field of Airtable as one of ours, and how its cells are read later. Start at `plan.ts`.

| File | Job |
|---|---|
| `plan.ts` | `planFields`: every type, and what is said about it |
| `planned.ts` | `PlannedField` and `Reads`: what planning hands to whoever reads the records |
| `choices.ts` | Options of selects: names, colours, order |
| `looks.ts` | Formats of dates, money, durations and results |
| `computed.ts` | Formulas, rollups, lookups, counts |
| `links.ts` | Links between tables, one-sided and in pairs |
| `kinds.ts` | What a field holds, for translating formulas |

- **Whatever has no counterpart becomes a text with its last value**, and the report says so with the options it had.
- Names, IDs, options and settings aren't checked here. Unpacking sends each field through the check of a request and says what it had to change.
- Airtable names no conditions of lookups, rollups and counts. They can't be known, so the report says that once. The comparison finds the fields that have one, also lookups of links, which are compared by the names of the records.
- A link takes one record only if Airtable prefers that and no cell has more. That is only known once the records are read, see `describedTable` in `../plan.ts`.
