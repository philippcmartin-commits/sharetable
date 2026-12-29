# query

Reading records with a person's rights. Start at `read.ts` (what others call) and `eyes.ts` (what a person sees).

| File | Job |
|---|---|
| `read.ts` | `queryRecords`, `readRecord`, `readWritten` for the answers to writes. `Reads`: what lives as long as the server |
| `list.ts` | `listRecords`: any stretch of a list, for screens (decision 011) |
| `commentCounts.ts` | How many comments the records of an answer have |
| `groups.ts`, `summaries.ts` | Where groups begin and what they have in common; sums, averages and so on |
| `sealedPlace.ts` | Entries of a history, unreadable for whoever gets them: where a page begins, whose value is brought back |
| `history.ts` | `recordHistory` |
| `restoreValue.ts` | `restoreValue`: writes one value of a history entry again, as an ordinary change |
| `eyes.ts` | `Eyes`: rows, links, lookups and names as one person sees them |
| `plan.ts` | A request with names, view and rights worked in: `Plan` |
| `view.ts` | What a stored view asks for, and when it is refused |
| `fieldNames.ts` | Fields by ID or name, only among those the person can read |
| `order.ts` | Filter, search and sort over a whole table |
| `turns.ts` | Breaks in long work (`Breaks`: also shared by several), one line for the whole server in which people take turns, the most time a question may take, a sort with breaks |
| `cursors.ts` | `Cursors`: the order of a query between its pages |
| `budget.ts` | `ReadBudget`: records per person and hour |
| `moment.ts` | `moment`: the time of reading, to put answers and live messages in order |
| `answer.ts` | A record in the shape of the API |
| `hiddenBy.ts` | Which fields the conditions "show only if" hide for a record, with full values (decision 036) |
| `showing.ts` | The same as an answer for one record of a view, where the person can't see a field in a condition |
| `matches.ts` | `recordMatches` with full values, for the access service |

## Rules

- Record rules and the filter of a page read full values (`Sight`, `context` of the stage). Everything a person or a view chooses reads through `Eyes`. Never mix the two.
- A hidden field answers like an unknown one (`fieldFinder`). `doorFields` count as hidden here; they are for the page's own configuration.
- Nobody sends a record without `eyes.row` in the same moment and `budget.take` right before.
- Comments and files: `new Eyes(stage, gate)` with `visibleRow` finds the record, `budget.take(gate, tableId, 1)` counts it.

## How we read decision 002 where it leaves room

- **Shared view with a hidden field:** refused, also if only a group or colour uses it. With "may reveal" its conditions and sorts work, but links in them are still cut to visible ones. The field itself is never sent. In a personal view "may reveal" counts for nothing.
- **Search** looks in the fields of the answer.
- **Chain of lookups:** the stored item doesn't say which records its values come from. If something is hidden along the way, the values are read again from the record in between.
- **A lookup shows its values** also when the field it shows is hidden in the other table. Whoever made it was warned.
- **After an own change that moves a record out of sight** the answer leaves it out. The change is saved.
- **History** never mentions what it left out: no order-only changes of links, no "too long" of a lookup that may be about hidden records, no old values of a chain of lookups with hidden records. `by` is empty for automations.

## Pages

- The first page works out the whole order; it breaks every 12 ms. The cursor names a list in memory and a position.
- The list belongs to one session or token, to the door it was opened through (base, page, draft, part of a dashboard), and to one `Plan.key`: conditions, sort, search and the rules behind them. If a rule, view or right changes, the cursor is unknown. If only data changes, order and matches stay those of the first page, while each record is checked and read anew.
- Limits are in `CURSOR_LIMITS`. A restart forgets all lists.

Speed: `packages/server/test/query/measure.ts`.
