# matching

What a filter means, for the server and the browser. Start at `filter.ts`. No schemas here, no clock and no database: whoever calls says what time it is and what the names are.

| File | Job |
|---|---|
| `filter.ts` | `compileFilter`: the one place that decides whether a record matches |
| `belongs.ts` | `isLeftOver`: whether the value of a condition was made for another kind of field. Where a filter guards something, "is not" then matches nothing |
| `answers.ts` | `goThrough`: what a form asks, given what was answered before |
| `cells.ts` | `CellContext`, reading a field of a record, how a type behaves |
| `cellText.ts` | A cell as text, the same for everybody |
| `written.ts` | Numbers, days and times as the screen shows them, in the language and country of whoever reads |
| `searching.ts` | `finderFor`: whether a cell has a text in it, as the API writes it or as the screen shows it |
| `dates.ts` | Turns "today" or "this week" into days |
| `days.ts` | Days and instants in time zones |
| `zones.ts` | In which zone a field shows its moments (decision 035) |
| `clocks.ts` | Which fields follow the zone of their base, whether clocks in two zones ever differ, and an example of it. Apart, because the page of a form does without |

The server imports these through `packages/server/src/data/filter`, `data/cells` and `time`. The browser uses them for forms, so that it asks what the server will ask.
