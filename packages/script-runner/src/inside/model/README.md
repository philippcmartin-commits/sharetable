# model

`base` and all it leads to. Written from the names and shapes that scripts for tables know (decision 016).

| File | Job |
|---|---|
| `base.ts` | The base: tables and people |
| `table.ts` | A table, and writing records |
| `view.ts` | A view |
| `field.ts` | A field |
| `fieldTypes.ts` | The one place that translates our field types and options into those that scripts know |
| `selecting.ts` | Reading records: the options, checked, and the call |
| `query.ts` | The answer: records as copies |
| `cells.ts` | One cell: as value, as text, and as it is written |

An empty checkbox is `false` and an empty count 0, as the server reads them; everything else that is empty is `null`. A dateTime field without a time zone of its own has the zone `client`, because scripts aren't told the zone of the base.
