# Formulas

A **Formula** field works out its value from the other fields of the record. You write it once, and it holds for every record, also for the ones made later.

Fields stand in braces: `{Price} * 1.19`. Text stands in quotation marks: `IF({Paid}, "done", "open")`.

The list of all functions stands in the app, in the editor under the formula: a field with **Find a field or a function**, and below it every function in groups — **Conditions**, **Numbers**, **Text**, **Dates**, **Lists**, **The record**. Each says what it does and shows an example. Click one to put it in, or write it yourself. Some of them:

- `IF(condition, then, else)` and `SWITCH(value, pattern, result, ..., default)`
- `SUM`, `AVERAGE`, `MIN`, `MAX`, `ROUND`
- `CONCATENATE`, `LEFT`, `TRIM`, `SUBSTITUTE`
- `DATEADD`, `DATETIME_DIFF`, `TODAY`, `WORKDAY`

The server checks the formula when you save. If something is wrong, the message says what, and the wrong part is marked in the text.

A **Rollup** is a formula over the records behind a link; the values stand there as `values`, for example `SUM(values)`. See *Linked records*.

Days and times are read in the time zone of the base, which stands in **Name and time zone** of the base menu. Under the formula you can also set how the result looks: as a number, a text, a day or a time.

The result of a formula cannot be typed over. Before you delete a field, the app says what uses it: fields with formulas and lookups, views, automations.
