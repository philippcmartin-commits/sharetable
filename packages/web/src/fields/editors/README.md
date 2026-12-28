# editors

One editor for each kind of field, most of them with the styles in `Editors.module.css`. `../CellEditor.tsx` chooses, `../types.ts` is what all of them get.

- `useWritten.ts` what Enter, Tab, Escape and leaving mean, for everything one writes.
- `useLeave.ts` saves what was begun when an editor is taken off the screen. Only Escape gives it up.
- `TextEditor.tsx`, `LongTextEditor.tsx`, `NumberEditor.tsx` (also money, percent and duration).
- `RichTextEditor.tsx` long text with formatting, in the detail of a record; `marking.ts` puts the marks in.
- `CheckboxEditor.tsx`, `RatingEditor.tsx`.
- `DateEditor.tsx` a date with or without a time, written or chosen in `MonthGrid.tsx`; `month.ts` its weeks and keys.
- `ListEditor.tsx` choosing from a list, used by `ChoiceEditor.tsx`, `PeopleEditor.tsx` and `LinkEditor.tsx`. `linkChoices.ts` finds the records for the last one, in a table or behind a page of an interface.
- `AttachmentEditor.tsx` files.
