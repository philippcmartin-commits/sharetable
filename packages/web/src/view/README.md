# view

The screen of an open table: which view it is, its bar, and the records below.

- `TablePage.tsx` finds table and view of the address, and says why one can't be shown.
- `ViewScreen.tsx` the bar and the records, and what the columns of a grid can do to the view.
- `useOpenTable.ts` the store of the open table, its changes and the settings of the view, for as long as the screen is there.
- `ViewBar.tsx` name, search, undo and redo. `SearchBox.tsx` and `UndoButtons.tsx` are for pages of interfaces as well.
- `NewRecordButton.tsx` the button in the bar, for pages of interfaces as well.
- `settings/` fields, filter, group, sort, colour and height of the view.
- `fieldMenu.ts` what the head of a column offers. What it does to the field itself is in `src/structure`.
- `WidthDialog.tsx` the width of a column as a number, for the keyboard.
- `AskDelete.tsx` asks before many records are deleted, or before any where nobody could bring them back.
- `Outdated.tsx` says that the records shown are from before, when the newest can't be fetched.
- `Unsettled.tsx` values that aren't saved yet, with "try again", and conflicts one after the other. The shell shows it, so it stays when another table is opened. `Notices.module.css` is the look of both.
- `ConflictDialog.tsx` two people changed the same cell.
