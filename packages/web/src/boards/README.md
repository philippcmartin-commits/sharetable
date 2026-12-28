# boards

The views that are not a grid: kanban, calendar, gallery and timeline. `view/ViewScreen.tsx` shows `Board.tsx`, and that loads the one that is needed.

- `Board.tsx` chooses the board, or says what is missing.
- `Ready.tsx` waits for the first records.
- `GridCards.tsx` a grid as a list of cards, for small screens. `view/ViewScreen.tsx` offers it.
- `Missing.tsx` in place of a view that lacks a field, with the setting to choose another.
- `fits.ts` which fields can make stacks, covers and dates, and what a view lacks. Tested.
- `useBoard.ts` what all boards can do with records: new, delete, undo, and telling what went wrong.
- `RecordMenu.tsx` the menu of a record.
- `useDrag.ts` dragging with mouse, pen and finger. Escape ends it.
- `useSeen.ts` the visible part of a board.
- `useRemembered.ts` how someone looks at a view, kept in this browser: the scale of a timeline, month or week, whole or cut covers.

Folders:

- `cards/` one record as a card, and long lists of cards.
- `dates/` records along the days: reading, moving, loading only some weeks.
- `kanban/`, `calendar/`, `gallery/`, `timeline/` one board each.

All of them read from `table/TableData.ts` and change records through `table/Changes.ts`, as the grid does. Clicks are heard once by the board and
not by each card: `data-record` says which record it is, `data-open` and `data-menu` what is wanted.
