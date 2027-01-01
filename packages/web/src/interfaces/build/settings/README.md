# settings

What stands beside the page. Every group has a `Section`, so that a problem can lead to it.

- `SettingsPanel.tsx` which groups there are for the page or the chosen item. `Group.tsx` one of them, which can be folded up.
- `AboutGroup.tsx` name and texts, and the pages of an overview. `ItemGroup.tsx` title, place and size of an item.
- `RecordsGroup.tsx` table, conditions and order. `FieldsGroup.tsx` which fields, with `FieldRow.tsx` for each and `fieldList.ts` for their order. `FieldSettings.tsx` the one that is chosen in an open record.
  Both change it through `fieldSettings.ts` and show `FieldConditions.tsx`.
- `LooksGroups.tsx` layout and colours, `looks.ts` what a layout begins with. `ChartGroup.tsx` what is measured and by which groups.
- `ReadersGroup.tsx` what readers may do. `buttons/` buttons beside records and on a dashboard. `OpenGroup.tsx` the page for an opened record.
- `ExtensionGroups.tsx` which extension, its tables and its settings, with the parts of `extensions/choosing`.
- `Conditions.tsx` conditions of a page. `useFollowed.ts` begins an editor anew after an undo.
- `Settings.module.css` looks of the panel, `Fields.module.css` of the list of fields.
