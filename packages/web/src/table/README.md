# table

The records of an open table, outside of React.

- `TableData.ts` one list on the screen: opens it, loads the places that are looked at, follows changes of others, and opens it again when something could have moved. `hold()` keeps everything in place while someone edits.
  Several lists side by side use `wantEach`, and a view of some weeks `narrow`.
  `hold({ still: true })` is for a cell that is being edited: then not even another search moves anything.
- `tableState.ts` what the screen follows of such a list. `FreshRecord.ts` keeps a record that was just made in it until the person leaves it. `adder.ts` what "New record" in the bar does in the view that is on the screen.
- `listRequest.ts` what a list depends on, and the request for it. `stretches.ts` which places of a list are still missing.
- `KnownRecords.ts` records by ID, each as new as it was ever seen, and which ones are gone. `OwnValues.ts` what this person has entered and the server hasn't answered yet, on top of that. `FollowedRecord.ts` the one that is open in detail.
- `Changes.ts` every change of records: shown at once, saved in order, undone and redone. `steps.ts` what an entry of the undo list is made of, `runStep.ts` carries one step out.
- `openChanges.ts` the changes of the last tables, with their undo lists. They outlive the screen: `changesOf({ baseId, tableId })`.
- `askDelete.ts` asks before records are deleted that can't be brought back, which is so behind a page of an interface. `view/AskDelete.tsx` shows it.
- `duplicating.ts` who may copy records, and what is said afterwards.
- `pendingRecords.ts` the records with a value that isn't saved yet.
- `unsettled.ts` values that couldn't be saved, and conflicts, until the person has decided. `view/Unsettled.tsx` shows them.
- `saveCell.ts` one value that somebody entered, the same way for every view.
- `linkNew.ts` a link field in which some records only have a name yet: they are made and linked in one request, and undone together.
- `ViewDraft.ts` the settings of the open view while someone changes them, and saving them.
- `viewFields.ts` which fields a view depends on, and a view without fields that are gone.
- `viewConfig.ts` what a view asks the server for, and the values that a new record gets from filter and group.
- `recordColor.ts` the colour that a view gives to a record.

The rules for the order of answers and live messages are at `LiveMessage` in `packages/shared/src/api/live.ts`.
