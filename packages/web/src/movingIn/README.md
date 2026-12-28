# movingIn

Moving a base in: from Airtable, from Baserow, from CSV files or from the ZIP file of a base. Every way shows first what comes along and what doesn't, then starts, and then `../moving` follows it.

- `MovingIn.tsx` the page: the four choices, the ways, and what comes after a start. `sources.ts` the words of the choices. `Started.tsx` the progress.
- `Step.tsx` one step with its heading, "Back" and the main button. The focus goes to the heading.
- `NewBase.tsx` name and time zone. `MatchPeople.tsx` who is who. `Kinds.tsx` one of a few, each with a sentence.
- `TableCounts.tsx` the tables with their numbers. `StaysBehind.tsx` what will be missing or different.
- `starting.ts` a start that never makes two bases because an answer got lost. It knows by source and name what it was, so another base starts at once. `problems.ts` what to do about an error.
- `useStoppable.ts` a long question that ends when somebody goes back. `useHeld.ts` asks before the browser closes the page.
- `airtable`, `baserow`, `files` one folder for each way.

A way stays mounted but hidden while somebody looks at another one, so nothing has to be entered twice. When an import starts, all of them are unmounted.
**Tokens and passwords are in React state and in the body of a request, nowhere else**: not in the address, in storage, in a message or in what `../moving` remembers.
Names from other programs and from files are only ever shown as text.
