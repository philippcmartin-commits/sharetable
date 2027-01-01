# Toastable: map for AI and people

Self-hosted database app (tables, views, forms, interfaces, automations, scripts, access rules). One Node process, one data folder.
Read this file, look up the rest. Nobody needs to read the whole project, and no folder needs to be read file by file.

## Find it without reading

```bash
node tools/find.ts password reset          # files about these words, best first
node tools/find.ts settleApprovals         # one function or type: where, who uses it, its tests
node tools/find.ts packages/server/src/access   # a folder in one line per file; or one file: what it gives, takes, who uses it
```

It reads the code as it is now, so it is never out of date. Works like this for most changes: words, then the README of the folder it names, then the two or three files.

**Look up in these, don't read them whole:** `docs/developers/reference/routes.md`, `SECURITY.md`, `docs/decisions` (only the one that is named), `docs/known-limits.md`, `packages/words/{de,fr}`, `pnpm-lock.yaml`.
**Print little:** send the output of long checks to a file, and look for `FAIL` or `problem(s)` in it.

## Where things are

| You want to change | Go to |
|---|---|
| Types, request schemas, permission names, API contract | `packages/shared` |
| Database, access rules, records, formulas, automations, HTTP | `packages/server` |
| Extensions: translating, the closed frame, what authors import | `packages/extension-kit` |
| Isolation of user scripts | `packages/script-runner` |
| A text that people read, in English, German and French | `packages/words/README.md` |
| The app in the browser | `packages/web` |
| Checks that fail the build, builds, trials, the lookup | `tools/README.md` |
| What people install: setup window, app, start, updates | `packages/setup` |
| Why something is the way it is | `docs/decisions` (one short file per decision) |
| How the parts work together | `ARCHITECTURE.md` |
| Setting up, recipes, API, tests, releases, own versions | `docs/developers` |
| What people are told is new | `CHANGELOG.md` |
| Threats and OWASP ASVS status | `SECURITY.md` |
| Not tried, missing, known limits | `docs/known-limits.md` |

## Commands

Needs Node 26 (`node --version`). If another version is active, put Node 26 first in PATH for the one command.

```bash
node tools/check-all.ts
```

It runs types, tests, size, borders, unused things, texts, docs, licences, known security holes and a build of the app at the same time, then the main ways through the app in the installed Chrome or Edge. That takes a few minutes. All must pass before a merge.
Start it with `node`, not `pnpm`: pnpm would use the Node it was installed with.

| Single parts | |
|---|---|
| `node node_modules/vitest/vitest.mjs run packages/server/test/query` | Tests of one folder or file |
| `node node_modules/typescript/bin/tsc -p tsconfig.json` | Types only |
| `node node_modules/vite/bin/vite.js build packages/web` | Builds the app, the server sends it after its next start |
| `node tools/check-flows.ts editing` | One way through the app in a real browser. They are in `tools/browser/flows`; `large` measures scrolling with 50,000 records and only runs by name; `--older` plays a browser of 2024 |
| `node tools/build/program.ts` | The whole program in `dist/program`, as it is installed. `node tools/check-flows.ts --built begin scriptRuns` tries that instead of the source |
| `node tools/build/release.ts` | What people download: the program with this Node and a file to install it, and beside it one file to double-click. For tests install with `--to`, `--data`, `--port` and `--no-autostart`, all in a temp folder |
| `node tools/build/trySetup.ts <file>` | Tries the setup file that `release.ts` made beside the folder, such as `dist/Toastable-Setup.exe`, in a temp folder and without a window |
| `node tools/build/updateTrial.ts <older version>` | Installs an older version in a temp folder, fills it, updates it to this one and compares the data. A folder, commit or tag |
| `node tools/build/selfUpdateTrial.ts <folder>` | Lets the folder that `release.ts` made update itself, twice and to a version that doesn't run, with a server that stands in for GitHub |
| `node tools/build/packs.ts` | Makes the packs of Linux and Mac on this computer. Only for whoever publishes |
| `node tools/build/signRelease.ts <packs>` | Signs the packs of a release, with the key of `signingKey.ts`. Only for whoever publishes |
| `node tools/build/notes.ts <version> [files]` | The text for a release out of `CHANGELOG.md`, with SHA-256 sums |
| `node tools/look/icons.ts` | Draws the icons for home screens again, after a change to `mark.svg` |
| `node tools/load/ten.ts` | Ten people work in one base for a minute. Fails if an edit is lost or a change takes over a second to reach the others. Needs a quiet computer, see `tools/load/README.md` |
| `node tools/doctor.mjs` | What this computer still needs. `--json` for programs |
| `node tools/build/reference.ts` | Writes `docs/developers/reference` anew, after a change to routes, permissions, the database or commands |
| `node tools/browser/demo.ts` | A server with invented data, deleted when it stops |
| `node packages/server/src/app/main.ts start --data <folder>` | The server on `http://localhost:4300`. Never with a real data folder for tests |

## Common tasks

Step by step in `docs/developers/recipes.md`. The short form:

- **A new route:** declare it in `packages/shared/src/api/routes`, write its handler in `packages/server/src/handlers`, and give it an example in `packages/server/test/everyRoute`. Without the example it does not compile.
- **A new route that takes tokens:** give it a tool or a reason in `packages/server/src/mcp/toolRoutes.ts` (decision 019). A test fails otherwise.
- **A change to stored data:** a new file in `packages/server/src/db/migrations`. Never change an existing one: installations have run it already. Name it in `CHANGELOG.md`.
- **A new field type:** start in `packages/shared/src/model/cells.ts`; the compiler then names some of the places. It does not name these in `packages/server/src/data`: `cells/validate.ts`, `cells/convert.ts`, `exports/values.ts`, `structure/convert.ts`.
- **Why can't someone see this?** `packages/server/src/access/explain.ts` (route `explainAccess`) says which rule decided; `packages/server/src/data/query/eyes.ts` applies it to records.
- **A new screen:** a folder in `packages/web/src`, a place in `state/place.ts` and in `packages/shared/src/api/appPaths.ts`, a line in `shell/Shell.tsx`.
- **A new formula function:** the file of its topic in `packages/server/src/formula/functions`.
- **Something that depends on who asks:** never decide it yourself; take `TableAccess` from the access service (decision 002).

## Rules

1. A code file has at most 300 lines, a Markdown file at most 250. Split by topic, not by line count. Only generated files and tables of test cases are exempt, by a listed path in `tools/limits.ts`.
2. One topic per file, and the file name says which. No `utils.ts`, `helpers.ts` or `misc.ts`.
3. Every folder under a package's `src` with 3 or more code files has a `README.md`: what is in it, where to start, rules. Update it in the same commit, and the page in `docs/developers` that it makes wrong. What people notice gets a line in `CHANGELOG.md`.
4. Only `packages/server/src/db` and `packages/server/src/data` may touch the database. Everything else calls the data layer with the acting user.
5. Values from users never become part of an SQL string. Table and column names in SQL are constants.
6. Stored references use IDs, never names.
7. New dependency: MIT, Apache-2.0, BSD or ISC only, exact version, with a reason in `docs/decisions`.
8. Never put Airtable records, client names, tokens or original scripts in this repository. Use invented data.
