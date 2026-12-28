# settings

The right side: the settings of the chosen step, or of what starts the automation.

- `SettingsPanel.tsx` picks the form and shows what is missing.
- `triggerForms.tsx` and `stepForms.tsx` a table with one form for each. A new kind needs an entry, and the compiler says so.
- `telling` the two steps that tell people something: "notify people" and "send an email".
- `BranchesForm.tsx` the cases of "only if", `SortForm.tsx` sorting a list. `schedule` certain times. `script` a script: what goes in, and what comes out.
- `FieldWrites.tsx` the fields that a step fills in, `writes.ts` the same as data. `FieldInput.tsx` the value of one field: from a list, or free with values from the automation. `MomentInput.tsx` a day with a time.
- `PlaceChoices.tsx` choosing a table, a field or a view. One that was deleted is shown as such.
- `ticking.ts` fields that change with the time, so that "when a record is changed" can warn about them.
- `problemWords.ts` what is missing, in words. `Settings.module.css` the look of all forms.
