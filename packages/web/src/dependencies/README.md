# dependencies

What uses a field, and what it uses itself: "Show dependencies" in the menu of a column and in the dialogs that change or delete a field. The server decides who hears what (`packages/server/src/data/dependencies`), nothing is left out or added here.

- `openDependencies.ts` which field's list stands beside the table.
- `DependenciesPanel.tsx` the list beside the table, on a phone over it. Loaded when it is opened first.
- `DependenciesDialog.tsx` the same over the dialogs of a field.
- `Dependencies.tsx` both halves, what may use the field, and what can't be known.
- `Lines.tsx` the groups and their lines. A line can be opened further, and a circle ends where it began.
- `lines.ts` what a line says and where it leads. `words.ts` the texts for it.
- `useDependencies.ts` fetches the list, and again after a change.
