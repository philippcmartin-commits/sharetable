# dashboard

Start with `useDragging.ts` for the mouse and fingers, and with `useArranging.ts` for the rest.

- `arrange.ts` places and sizes in twelve columns, without a screen.
- `lines.ts` where things stand that follow each other in lines, and which place belongs to a point. Without a screen too.
- `drawn.ts` reads for `lines.ts` how the page is drawn now, and scrolls it at its edge.
- `follow.ts` a pointer from the press to letting go: after 6 pixels, or after a rest for a finger on a title. Escape ends it, and so does a button that was let go elsewhere. The fields of a record are dragged with it too.
- `useDragging.ts` dragging something new onto the page or an item to another place, and the question of which table. `useGliding.ts` lets the others glide out of the way.
- `useArranging.ts` moving with the keyboard, resizing, copying, adding and deleting. Everything pulled with the mouse is one change, made at the end.
- `useHandleFocus.ts` keeps the keyboard on the item that it was on, when others come, go or move.
- `words.ts` what an item without a title is called.
- `AddItem.tsx` what can be added (`KINDS`), as buttons above the page and as tiles on an empty one. One more line there is enough for one more kind.
- `Dragged.tsx` the card at the pointer, the place for something new, and the menu with the tables.
- `ItemTools.tsx` the handle and the corner of each item.

Rules

- The place is worked out from the sizes of the items, never from where they are on the screen at the moment. Otherwise they would jump back and forth, because they move aside.
- An item that is dragged stays in the page, and only CSS (`order`) draws it elsewhere. Its records aren't loaded again, and the finger on it isn't lost.
- What was let go is shown at its place until the page is drawn with it.
