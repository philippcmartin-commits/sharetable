# structure

Changing tables, fields, views and the base itself. Everything here opens from the sidebar or from the head of a column.

- `asking.ts` the questions there are. A menu sets one of them, and `AskStructure.tsx` loads and shows its dialog. `StructureDialog.tsx` says which dialog belongs to which question.
- `rights.ts` what this person may change, so that nothing is offered that the server refuses.
- `actions.ts` what several places do: delete with "Undo" and what that would break, duplicate, save a view.
- `baseParts.ts` the pages of a base beside its tables, as far as somebody may open them.
- `placeMenus.ts` the menus of a table, a view and the base.
- `useFieldActions.ts` what the columns of the open view can do to the fields, and where a new field goes.
- `TableDialogs.tsx` new table, its settings, deleting it. `BaseDialogs.tsx` the same for the base. `BaseLook.tsx` its colour, drawing and logo.
- `FollowingZone.tsx` what another time zone of the base changes.
- `DuplicateBase.tsx` the same for a whole base, and what stays with the original.
- `DuplicateTable.tsx` a copy of a table: its name, with or without records, and how far it is.
- `ExportTable.tsx` a table or a view as a CSV file. `writeExport.ts` starts it and waits for it.
- `Uses.tsx` what stops working without a table, field or view, as the server says it, for the dialogs that delete one. For a field `../dependencies` has the whole list. `DeleteView.tsx` asks only if there are some.
- `NewView.tsx` type, name and owner of a new view. `viewConfigs.ts` which fields a type needs.
- `freeName.ts` a name that isn't taken.
- `importing.ts` finds the import dialog of `src/importing` once it is there.
- `Structure.module.css` styles that these dialogs share.
- `field/` the dialogs of a field. `settings/` what can be set for each type.
