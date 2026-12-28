# cards

- `Card.tsx` one record: its name, the visible fields that have something in them, colour and cover. `cardAt` finds the card of a click.
- `cardFields.ts` what is on a card, from the settings of the view. Tested.
- `CardList.tsx` cards below each other, for stacks and for lists at the side. Arrow keys go from one to the next.
- `useRows.ts` which rows are drawn and where, when heights are only known after drawing. What one looks at stays in its place.
- `Tops.ts` where each of many rows begins. Tested.

Whoever scrolls by more than a screen from one drawing to the next sees empty cards until the scrolling slows down.
