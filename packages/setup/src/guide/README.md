# guide

The questions of the setup and the pages of the app. All texts here go through `t`, with translations in `packages/words/de/setup` and `fr/setup`.

| File | Job |
|---|---|
| `guide.ts` | Which address shows what, and the language |
| `context.ts` | What all pages know, and what a page is |
| `start.ts` | The first page of the setup: create, connect, update |
| `repair.ts` | Repairing, asking where the tables are, and what was done in the end. Also what a setup file may do with the version that is here |
| `lost.ts` | What is said when the tables are missing or damaged, and how a backup is brought back |
| `create.ts` | What this computer is, where the tables go, installing, the firewall |
| `connect.ts` | The link, what it leads to, the certificate |
| `opening.ts` | Opens Toastable itself in the browser of the person, and knows whether it arrived |
| `opened.ts` | The pages about that: it opens, it is there, it isn't there; and the choice of the browser |
| `home.ts` | The app: the Toastable here, those of others |
| `glance.ts`, `moments.ts` | How it is at one look; times and sizes as people say them |
| `switches.ts` | Starting with the computer and the icon on the desktop: boxes in the setup, switches in the app, and what helps a computer that is always on |
| `copies.ts` | The last backups and snapshots, to look only |
| `troubles.ts` | "Something isn't right": one button for each trouble, another browser, a new password |
| `keptOut.ts` | Why others can't get in: Toastable, the firewall of each system, the network |
| `public.ts` | An address on the internet: what it means and needs, asking for the domain, how it is now, taking it back |
| `rented.ts` | A rented server: whether one is right, and what to do step by step, with the lines to copy. It changes nothing |
| `inToastable.ts` | Buttons that open a certain page of Toastable, where people sign in |
| `removal.ts` | Takes Toastable away again: what the person is asked, and what they read last |
| `local.ts` | Asks the Toastable on this computer: its address, whether it has an admin, the port for others |
| `work.ts` | What takes longer than a page may |
| `reasons.ts` | What went wrong in the words of the person, and what they can do |
| `report.ts` | "Send an error report": all of it to read, and the link that opens the mail program |
| `lastErrors.ts` | The last errors out of the two logs, for a report. The logs lie in the same places on every system |
| `thisComputer.ts` | The name of the system for a report, and the names of the account and the computer, which never get into one |
| `frame.ts`, `parts.ts` | The page around it, and its parts |

- **Nothing here changes the computer itself.** That goes through `../systems/computer.ts`, which tests replace.
- Secrets (the code of the first admin, an invite) stand only behind an address that works once (`wayTo` in `../window/server.ts`). They are never shown or stored, and never put on the command line of a program that stays. On Linux the browser itself starts us with the link; that one ends at once and hands it on through a channel (`openElsewhere` in `../app/open.ts`).
- **Nothing can be brought back or deleted without signing in.** A page here only leads to the one in Toastable.
- A page that is asked for out of order leads back to the question that is missing.
- Every problem says what the person can do next. A new `Why` in `../install.ts` needs its words in `reasons.ts`, or the types don't fit.
