# drafts

Changing something in a draft that the server keeps: an automation, a page of an interface.

- `OpenDraft.ts` what is open in an editor. It saves after each change, one request at a time, and notices when somebody else was faster. Then the person chooses. `../automations/draft/OpenAutomation.ts` and
  `../interfaces/build/draft/OpenPageDraft.ts` say what is special about theirs.
- `history.ts` undo and redo. Typing in one field is one change.
- `lost.ts` the message when the last changes of something closed weren't saved, with a way to save them after all.
- `sameContent.ts` whether two drafts say the same.
- `sayWithUndo.ts` a message with an "Undo" for exactly what it says. It goes away with the next change.
- `useUndoKeys.ts` Ctrl+Z and Ctrl+Y for whatever is open.
