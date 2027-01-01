# record

One record with everything about it, beside its view. The address of the page has its ID, so a link opens it again.

- `RecordPanel.tsx` the frame: name, previous and next, tabs or two columns, keys. Loaded when the first record is opened.
- `RecordFields.tsx` all fields in the order of the view, the hidden ones below. On a page some can stand beside each other: `rows.ts` puts them into rows.
- `arranging.ts` how the builder of a page takes the place of the plain fields. Nothing here loads it.
- `showing.ts` which fields a condition hides for a record, by the values on the screen (decision 036). `useHidden.ts` the same for the open record, with what is being typed; in a base it asks the server about conditions with a field that the person can't see.
- `FieldValue.tsx` one field: its editor, or the value if it can't be changed. A text that couldn't be saved stays in it, with "try again".
- `useKeptRecord.ts` leaves a record on the screen that goes away while somebody writes in it.
- `HistoryList.tsx` what changed, when and by whom, and bringing back a value; `historyTexts.ts` the words for it.
- `LinkByHand.tsx` the link to the record, for browsers that don't let the app copy it.
- `shownPart.ts` which part of a record is open, for places that lead there.

The record comes from `TableData.follow`, which has all fields and hears of changes. The panel is no dialog: the view beside it stays usable.
