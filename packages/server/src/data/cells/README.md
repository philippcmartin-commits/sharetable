# cells

What a single cell can hold and how it looks. No database here. Start at `context.ts`.

| File | Job |
|---|---|
| `context.ts` | `CellContext` (names of records, people, files), `cellOf` to read a field, how a type behaves, `lookOf` for how it is shown. Kept in `packages/shared/src/matching` |
| `validate.ts` | Checks a value from a request and gives it the stored shape |
| `convert.ts` | Text into options, links, people, dates and numbers |
| `recast.ts` | The cell of one type as a value of another, for changing a field's type |
| `text.ts` | The cell as text, also kept there |
| `fullText.ts` | The cell as text with every digit and second, for a field that becomes a text and for exports |
| `read.ts` | The cell as the API and scripts get it |
| `compare.ts` | Sorting |
| `textOrder.ts` | The order of texts, with a faster way for plain ones |

Rules: read a cell with `cellOf`, never with `record.cells[...]`, because created, modified and number are kept on the record. Error messages never contain the value.
