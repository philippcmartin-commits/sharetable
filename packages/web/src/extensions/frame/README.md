# frame

An extension that runs, wherever it is shown. **`Frame.tsx` is the only place in the app that makes such a frame.**

The kit (`packages/extension-kit/src/host`) counts and checks what comes out of the frame and translates the keys of the manifest. What is here decides what a request may do.

- `held.ts` what an extension gets at its place: tables, fields, and what it may do there. Never more than the person has.
- `wiring.ts` every request of the frame, through the functions that the rest of the app uses. `OpenLists.ts` reading, `within.ts` whether a record belongs to the place, `words.ts` what the extension is told when something fails.
- `Pane.tsx` the frame with its line above, for pages and bases. `useCode.ts` which version runs: it stays until the person takes the new one.
- `Running.tsx` and `useRunning.ts` the frame, or why there is none. `lastTime.ts` remembers one that got stuck, also if the whole page froze with it.
- `files` small pictures of files, and one shown large in the app.
- `OpenedRecord.tsx` the record window for a record that an extension has opened.

Rules

- **In a base the server can't tell a request of an extension from one of the app.** So `wiring.ts` and `within.ts` are all that holds it to the tables, fields, records and changes that were chosen. On a page the server holds it too.
- Whether a record belongs to the place is asked from the server each time. An extension can remember an ID or make one up.
- **The extension reads every error.** It gets fixed sentences in the language of the person, and the text of the server only goes to whoever writes it (`onRefused`).
- Another table or another field: the extension begins anew. Everything else it is told while it runs.
