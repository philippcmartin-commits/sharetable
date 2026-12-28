# app

"ShareTable" in the menu, and the ways the window is opened. What it shows is in `../guide`.

| File | Job |
|---|---|
| `open.ts` | Opens the window and waits for its end. There is one app at a time; a second start brings the first one back |
| `known.ts` | What the app remembers in a folder of its own: addresses, public certificates, the language, the browser for ShareTable, whether an icon on the desktop was wanted. No password, no session, no invite |
| `rehearsal.ts` | `guide --rehearse <folder>`: the whole setup in one folder, and the computer is asked for nothing |

On a computer that only uses the ShareTable of somebody else, the folder of the program has no `settings.json`. If one is made there later, it runs from the same version.
