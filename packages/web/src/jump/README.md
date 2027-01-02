# jump

Ctrl+K: a few letters, and one is at any base, table, view or interface.

- `Jump.tsx` the window with the search. `jumping.ts` whether it is open, and the key.
- `goals.ts` everything one can jump to, in one list. The server says which tables and interfaces there are (`listDestinations`), only those that the person may open. Views come from the open base alone.
- `find.ts` what fits the letters, the best first.
- `opened.ts` what was opened last, for each person in this browser. Only IDs are kept: a name could tell something after the access is gone.
- `LastOpened.tsx` the same on the start page.
