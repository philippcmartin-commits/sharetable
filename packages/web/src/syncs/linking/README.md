# syncs/linking

What can be done with links in a table that is a copy. Opened from the menu of a field, and from the fields of a sync on the page "Syncs".

- `items.ts` what the menu of a field offers, and why something can't be done. Small, because it is loaded with the grid.
- `LinkingDialog.tsx` chooses the window, and asks before a link stops following.
- `MakeLink.tsx` names become a real link: the questions of `../making` for the linked table, then what changes and who will see what. `realLink.ts` is the part of it without a screen.
- `LinkHere.tsx` a link of one's own: one that follows names, or an ordinary one. `TableChoice.tsx` where it leads, also to a new table.

The last step always says who will see what. Whether a link goes back is asked and always sent, never taken over in silence.
