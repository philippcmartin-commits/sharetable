# settings

What can be set for a field, by type. `FieldSettings.tsx` chooses the right part.

- `Setting.tsx` a control with its name and a hint, and a box to tick.
- `DefaultValue.tsx` what new records begin with. The input is the one for suggested answers in forms.
- `OptionsEditor.tsx` the options of a choice, moved with the pointer or the arrow keys. `optionList.ts` is its logic. Text in "several at once" belongs to `FieldDialog.tsx`, so that saving takes it along.
- `NumberSettings.tsx`, `DateSettings.tsx` how numbers and dates look. `ResultFormat.tsx` offers the same for the result of a formula.
- `LinkSettings.tsx` a link to another table. `LinkedSettings.tsx` which linked records a lookup, rollup or count uses.
- `FormulaSettings.tsx` formulas and rollups. `FormulaEditor.tsx` the text with a list to put things in from, `insertable.ts` what is in that list.
- `functionList.ts` every function of the formulas with one line and an example. A new function on the server needs a line here too.
- `WatchedFields.tsx` which changes count for "last modified".
- `ButtonSettings.tsx` text and colour of a button, and which automation it starts.
- `TimeZonePicker.tsx` a time zone by its place.
- `Settings.module.css` styles that these parts share.
