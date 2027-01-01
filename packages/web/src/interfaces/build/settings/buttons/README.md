# buttons

The settings of buttons on a page.

- `ButtonsGroup.tsx` the buttons beside each record of a list or in the window of a record: text, order, adding, deleting.
- `ButtonDoes.tsx` what a click does: change the record, start an automation (or make one), open a page or an address, copy the link, delete.
- `WrittenFields.tsx` which fields it changes and into what. The value is chosen like the default value of a field.
- `ButtonMore.tsx` colour, the question before it, and for which records it is there.
- `LeadGroup.tsx` a button on a dashboard. There is no record, so it only opens something.

What a button may do for a reader is decided on the server (`doorActs` in `packages/server/src/access`).
