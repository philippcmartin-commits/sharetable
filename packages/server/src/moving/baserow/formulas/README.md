# formulas

Formulas of Baserow in our language. Start at `translate.ts`.

| File | Job |
|---|---|
| `translate.ts` | One formula: what it becomes, or `Untranslatable` with the reason |
| `parse.ts` | Text to a tree. Operators are calls of the function that does the same |
| `functions.ts` | Each function that has a counterpart, and what the parts are: `+` is for texts, numbers and dates there |

**A formula that might come out wrong is refused**, and the field becomes text with the last results. Where it is translated, the report compares every result with the one of Baserow.
