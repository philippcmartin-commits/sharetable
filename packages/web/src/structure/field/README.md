# field

The dialogs of a field: a new one, changing it, its description, deleting it.

- `FieldDialog.tsx` name, type, settings. It asks the server what a change would take away before it saves.
- `saveField.ts` sends only what this person changed, and tells apart: saved, something to look at first, and somebody else was faster. `NewerNotice.tsx` says the last one and switches between the own version and the newest state.
- `LossReview.tsx` the answer to that: how many values, and examples.
- `fieldDraft.ts` a field while it is written: where the settings of a type begin, what stays when the type changes, what is still missing, and what the server gets.
- `TypePicker.tsx` the list of types. `typeGroups.ts` its texts, and which types a field can become.
- `DescribeField.tsx` only the description.
- `DeleteField.tsx` asks first. `dependents.ts` finds what uses the field.
- `formulaNames.ts` field names inside a formula.
- `placing.ts` where a new field stands in the view.
