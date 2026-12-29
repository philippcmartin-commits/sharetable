# share

The window "Share" of an interface (decisions 031 and 032). The server decides everything; this shows what it said.

- `ShareWindow.tsx` the window: people first, then links (`links/`), and `rights.ts` who gets which part. A question about the window stands beside it (`onBeside`), because a form can't stand in a form.
- `tables/` the window "Share by link…" of a table and of a base, which makes the interface, too.
- `ShareButton.tsx` the button in the head, only for whoever may do something in the window. It opens the window again when a draft waits after looking.
- `PeoplePart.tsx` people: loads who has the interface, and shows the parts below.
- `Give.tsx` for whom, which role, and whether they see only what is theirs. `ClientLimits.tsx` the group of a client and what it sees of each table. `TableLimit.tsx` one table with the choice to limit it, also in the window for publishing.
- `Covers.tsx` what is open and what is limited, in words. `Who.tsx` who has it now, and where that comes from.
- `draft.ts` what was entered, what is still missing, and the request it becomes. `usePlan.ts` asks the server what the draft would open.
- `kept.ts` keeps the draft while one looks at the interface with the eyes of the client. For the same person, and once.
- `roles.ts` which roles count here, and what one is good for. `Share.module.css` looks of the window.

Rules

- **Every table begins without an answer.** Whoever shares says for each one what the client sees, and an open one is said as open.
- **What the window says about a table comes from the server**, worked out with the rules that requests go through. Never guess it here.
