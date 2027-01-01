# record

The fields of an open record while its page is being built: moving, choosing, adding and taking them off. Readers get none of this; `../../../record` draws the fields for them.

- `RecordBuilding.tsx` goes around the builder and gives `record/RecordFields.tsx` the component that it uses here (`record/arranging.ts`). It also holds the chosen field.
- `ArrangedFields.tsx` the fields with their frames. `FieldTools.tsx` handle and buttons at one of them. `AddField.tsx` the plus between rows, the button at the end, and the list behind both.
- `placing.ts` where a field goes: with the pointer (`placeAt`, `placed`) and with a key (`stepped`). Without a screen, so start here for the rules.
- `useFieldDrag.ts` dragging, with `../dashboard/follow.ts`. `usePlacing.ts` each change of the draft, what is said about it, and the undo.
- `chosen.ts` which field is chosen, and how the settings open a record. The settings of the field are `../settings/FieldSettings.tsx`.
- `conditionWords.ts` "Only there if Stage: Won" below a field. `OpenOne.tsx` the button that opens the first record.
- `OnAnotherPage.tsx` for a list whose records open on a page of their own: that page has another draft, so its fields are arranged there.

Rules

- **`rows` of a source is about looks and gives no rights.** It names fields that are shown, each once, never buttons. What it doesn't name follows in rows of its own.
- A page has no `rows` until somebody moves a field. From then on all of them are written, as they stood on the screen.
- Whoever builds may not see all fields. `placed` and `stepped` are told which ones are seen (`IsSeen`), so the others take no room, and none of them ends up elsewhere unasked.
- A field is found by what is beside it (`Beside`) and not by numbers, so a change of somebody else doesn't send it elsewhere.
- Fields are direct children of one grid. Moving one draws it elsewhere without taking its editor off the screen.
- A click in a value changes the value. Only the label and the frame around it choose and move.
