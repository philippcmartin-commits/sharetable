# fields

How the value of a cell looks and is edited, for every type of field and everywhere in the app.

- `look.ts` how a field draws its values. A lookup looks like the field it looks at, a formula like its result.
- `types.ts` what a view and an editor of a cell get.
- `fieldTypes.ts` name and icon of each type of field.
- `CellView.tsx` a value to be read. `CellEditor.tsx` picks the editor from `editors/`.
- `format.ts` a value as text, `parse.ts` text as a value, `numerals.ts` which signs numbers have in the language of the reader, `moments.ts` days and times in a time zone.
- `addresses.ts` which text is a link, and where it leads.
- `guess.ts` how a value that was just entered will look, until the server has answered.
- `newItems.ts` options and linked records that only have a name yet, and who may make them.
