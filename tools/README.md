# tools

What checks, builds and tries Toastable. Start each with `node tools/<file>`; nothing in here is part of the program people install.

| File | What for |
|---|---|
| `find.ts` | Where something is: by words, function, file or folder. `find/project.ts` reads the project, `find/answers.ts` answers |
| `check-all.ts` | Everything below that checks, tests and flows |
| `check-size.ts` | Lines per file, length of lines. The numbers are in `limits.ts` |
| `check-docs.ts` | Guides name every file, paths and links exist, the change log fits the version |
| `check-borders.ts` | Which part may import which |
| `check-unused.ts` | Exports nobody takes. Wanted ones are in `knownUnused.ts` |
| `check-texts.ts` | Every text has its translations. Its parts are in `texts` |
| `check-licences.ts`, `check-holes.ts` | Licences of dependencies, and known security holes in them |
| `check-web.ts` | How much the browser loads first |
| `check-flows.ts` | Ways through the app in a real browser, from `browser/flows` |
| `check-parcel.ts` | A parcel, before it is given to others |
| `doctor.mjs` | What this computer still needs |
| `files.ts` | Which files belong to the project, for all checks |

| File in `build` | What it makes |
|---|---|
| `program.ts`, `licences.ts` | The program as it is installed, with the licence texts |
| `release.ts` | What people download. Setup files: `windowsSetup.ts`, `unixSetup.ts` |
| `madeHere.ts` | Which packs were made on this computer. Only those are signed |
| `packs.ts` | The packs of other systems, made here out of the source and the Node of its makers, because nothing that GitHub has built is signed |
| `signingKey.ts`, `signRelease.ts` | The key that releases are signed with, and the signed file of a release (decision 040) |
| `selfUpdateTrial.ts` | Lets an installed Toastable update itself, twice and to one that doesn't run |
| `trySetup.ts`, `updateTrial.ts` | Tries a setup file, and an update from an older version |
| `tryRepair.ts` | Installs, damages and repairs for real, only on a Linux or Mac of GitHub |
| `tryDesktop.ts` | Switches the start with the computer off and on, and makes the icon on the desktop, only on a computer of GitHub |
| `tryServer.ts` | Prepares the computer as a rented server, with Caddy in front (decision 038), only on a Linux of GitHub |
| `reference.ts` | `docs/developers/reference` |
| `words.ts` | The lists of texts and their translations |
| `notes.ts` | The text for a release |
| `frame.ts` | The closed frame of extensions |

| File in `texts` | What it does |
|---|---|
| `find.ts` | Finds texts in the code |
| `lists.ts`, `indexes.ts` | Reads the translations, writes what the app loads |
| `formPage.ts`, `help.ts` | The page of a form, the help |
| `englishOnly.ts` | What stays English, with reasons |

`browser` has the flows and a server with invented data, `load` the test with ten people, `look/icons.ts` draws the icons, the smallest ones with `look/smallMark.ts`.
