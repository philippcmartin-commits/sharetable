# formulas

Brings one formula of Airtable into our language, or says why it can't. Start at `translate.ts`.

| File | Job |
|---|---|
| `tokens.ts` | The text in pieces, with its remarks; `Untranslatable` |
| `parse.ts` | The pieces as a tree that knows where each part stands in the text |
| `kinds.ts` | What a part gives, as far as the text tells |
| `patterns.ts` | Pieces of patterns for dates that ours doesn't know |
| `ours.ts` | Which functions there are here, and how many values they take |
| `translate.ts` | Goes through the tree and changes the places that differ |

It is a parser of its own and no search and replace, because a `+` or a `1` means something else depending on what stands beside it.

## What is changed

| There | Here | Why |
|---|---|---|
| `"a" + {Name}` | `"a" & {Name}` | Ours only adds |
| `{Done} = 1` | `{Done} = TRUE()` | A box is no number here |
| `{Price} = 0`, `{Price} = BLANK()` | `{Price} + 0 = 0` | An empty number is 0 there when it is compared |
| `FIND("a", {Name}, 0)` | `FIND("a", {Name}, 1)` | Ours counts from 1 |
| `"\d"` | `"\\d"` | Ours drops a backslash it doesn't know |
| `// remark`, `/* remark */` | nothing | Ours has none |

## What is refused

Unknown functions and fields, another number of values, unknown pieces in a pattern for dates or unknown units, if they stand in the formula as text. The field then holds the last results.

## Known differences in results

Nobody can see them in the formula. The comparison after the import finds them where they matter. `test/moving/airtable/formulas/results.test.ts` holds what ours gives.

- `VALUE("5k")` is an error here, because it could mean 5 or 5,000.
- Without a pattern, `DATETIME_PARSE` only reads dates like `2026-12-25`.
- `AVERAGE`, `MAX` and `MIN` of nothing are empty.
- `SEARCH` finds upper and lower case alike.
- `ARRAYJOIN` without a separator puts `, ` between the entries.
- A day without a time is the text `2026-12-25`, without a time behind it. A box is the text `1` or `0`.
- The names of linked records are joined with commas, also if a name has one.
- Everything is worked out in UTC, as it is there.

How Airtable behaves was written down from memory and not tried against a real account.
