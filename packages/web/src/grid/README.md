# grid

`Grid.tsx` puts everything together: what is chosen, what is edited, and which lines are drawn.

Logic without a browser, tested:

- `lines.ts` what stands at which height: records, heads of groups, the line for a new record. Also which line comes next for the keyboard, and the number of each for screen readers.
- `columns.ts` order, width and position of the columns.
- `selection.ts` the selected block, where a key goes, and how the block follows its fields when columns move.
- `tsv.ts` cells as text for the clipboard.
- `blockActions.ts` which cell gets which value when a block is pasted, filled or cleared.
- `pasteValues.ts` what a pasted text means in a field: values of the same kind go over whole, text from outside is read as its whole column is written.
- `copyRecordLink.ts` the address of a record, from that menu.
- `cellMenu.ts` the menu of a cell and of a group, with everything that a click can do there.
- `groupPath.ts` the groups around a group.
- `summaryText.ts` names and texts of the summaries.
- `sizes.ts` heights and widths that code and css share.

What it draws: `GridHeader.tsx`, `GridRow.tsx`, `GroupLine.tsx` and `GridFooter.tsx`.

What it reacts to:

- `useViewport.ts` the part that can be seen.
- `useSelection.ts` the chosen cells or the chosen head of a group.
- `useEditing.ts` the open editor. It knows record, field and revision from its start, so what is typed can't land in another cell.
- `useKeys.ts` the keyboard and the clipboard.
- `typeAhead.ts` keeps what is typed while a new record is on its way, so that it doesn't land in the cell chosen before.
- `usePointer.ts` clicks, drags, the handle for filling.
- `useNewRecords.ts` a new record in its place, ready for typing, and copies of records.
- `useBlock.ts` carries out copying, pasting, filling, clearing and deleting, and tells what went wrong where.
- `useChecked.ts` the records with a tick. `CheckedBar.tsx` what can be done with them.
