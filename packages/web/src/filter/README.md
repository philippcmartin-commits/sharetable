# filter

Writing conditions: for views, access rules, lookups, automations and forms. The server decides which records match (`packages/server/src/data/filter`).

- `FilterEditor.tsx` conditions on the fields of a table. `GroupEditor.tsx` the groups with "and" and "or", whatever the conditions in them are about.
- `ShowIf.tsx` "show only if" for a field in the settings of a view or a page (decision 036): the button, the frame around the editor, and the sentence that it protects nothing.
- `ConditionLine.tsx` one condition. Its right side can also be a value from elsewhere (`OtherValues`), as in automations.
- `conditions.ts` which operators and values fit a field, where a new condition begins, and what is missing in it.
- `filterForm.ts` for a filter that is saved with a button: `FilterFormContext` around the editors, and `isComplete()` before saving. It shows at the first unfinished condition what is missing. Without it, as in a view, an unfinished condition just doesn't count yet.
- `ValueInput.tsx` the right side of a condition. `DateInputs.tsx` for days and periods, `Pickers.tsx` for people and records.
