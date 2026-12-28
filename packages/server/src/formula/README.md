# formula

The formula language: parser, evaluator, functions. Knows nothing about records or the database.

| File | Job |
|---|---|
| `values.ts` | `FormulaValue`, `FormulaDate`, `FormulaError`, conversions between them, limits for texts and lists |
| `messages.ts` | What a cell says instead of a result, in the language of whoever reads it. A new `FormulaError` needs its line there |
| `functionTypes.ts` | What a function has to look like |
| `tokens.ts`, `parse.ts` | Text to syntax tree; `FormulaSyntaxError` with the position |
| `rename.ts` | Field names to IDs for storing and back for the editor |
| `compile.ts` | Tree to a function that calculates one record; type of the result; which fields it needs |
| `operators.ts` | + - * / & and comparisons |
| `functions` | One file per topic, each exports a list of `FormulaFunction` |

A formula is stored with field IDs, compiled once per field and then run per record. Text from users is only ever parsed, never run as code or SQL.
