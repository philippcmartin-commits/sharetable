# choosing

What an extension gets at a place: the same questions on a page of an interface, in a base and in the preview of the editor.

- `chosen.ts` everything about a connection (`ExtensionUse`) that needs no screen: a first suggestion, another table, another version, what is still missing.
  **A suggestion only reads.** Fields that the extension can do without are only suggested if they have the same name.
- `WhichExtension.tsx` which extension and which version, and what is new before somebody takes it. `needsWords.ts` says that in sentences, also before publishing.
- `SourceBox.tsx` one table that it needs: fields, conditions, order, what may be changed. Only what fits and only what the author asked for is offered.
- `SettingsOf.tsx` the settings that the author thought of.
- `ExtensionToAdd.tsx` the first question for something new.
- `Connection.tsx` all of that together, as the dialogs and the settings of a page show it. `Choosing.module.css` how it looks.
- `usable.ts` which extensions and versions there are.
