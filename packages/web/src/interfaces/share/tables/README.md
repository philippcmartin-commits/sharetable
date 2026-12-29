# interfaces/share/tables

"Share by link…" in the menu of a table and of a base (decision 034). The server makes an ordinary interface with an ordinary link in one step, so afterwards everything about it stands in the window "Share" of that interface.

- `ShareTables.tsx` the window: what goes out, then what the server says strangers get, then the address. Nothing is made before the last step, and then everything or nothing.
- `TableChoice.tsx` one table: which records and which fields.
- `draft.ts` what is chosen, what is suggested, and the request it becomes.
- `Tables.module.css` the look of the choice. The rest comes from `../links`.

Rules

- **What strangers get is said by the server**, never worked out here.
- A field that a rule hides from somebody is never suggested.
