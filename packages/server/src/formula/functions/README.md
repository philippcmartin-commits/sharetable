# functions

The functions of the formula language. A new one goes into the list of its file; `index.ts` collects them all.

| File | Functions |
|---|---|
| `record.ts` | RECORD_ID and the like, which the compiler works out itself |
| `text.ts` | LEFT, FIND, SUBSTITUTE and so on |
| `patterns.ts` | REGEX_MATCH, REGEX_EXTRACT, REGEX_REPLACE |
| `numbers.ts` | ABS, LOG, MOD, VALUE and so on |
| `rounding.ts` | ROUND, CEILING, FLOOR, EVEN, ODD |
| `totals.ts` | SUM, AVERAGE, MAX, MIN, COUNT over arguments and lists |
| `logic.ts` | IF, SWITCH, AND, ISERROR and so on |
| `lists.ts` | ARRAYJOIN, ARRAYUNIQUE and so on |
| `dates.ts` | The date functions |
| `dateMath.ts` | Adding, differences, working days |
| `dateFormat.ts` | Patterns for writing and reading dates |

Functions are pure: time and time zone come from `env`. Compare values with `equal` from `operators.ts`, as `=` does.
