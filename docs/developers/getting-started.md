# Getting started

About ten minutes, most of them waiting for packages. No database, no Docker, no account with anybody.

## What you need

| | |
|---|---|
| [Node 26](https://nodejs.org) | `node --version` has to say 26. Other versions on the same computer don't matter, as long as 26 comes first in PATH |
| pnpm | `npm install --global pnpm@11.9.0` |
| Git | The checks ask it which files belong to the project |
| Chrome or Edge | Only for the tests in a real browser. Nothing is downloaded |
| 1 GB of space | |

`node tools/doctor.mjs` says what is still missing and how to get it. It needs no packages and runs with an old Node too.

## The first run

```bash
pnpm install --frozen-lockfile --ignore-scripts
node node_modules/vite/bin/vite.js build packages/web
node tools/browser/demo.ts
```

The last one starts a server at `http://localhost:4310` with invented people and records, and prints how to sign in. Everything is deleted when you stop it with Ctrl+C.

`--ignore-scripts`: no package needs to run something while it is installed, so none may.

With data that stays:

```bash
node packages/server/src/app/main.ts start --data ./data
```

It listens at `http://localhost:4300` and prints an address with a code for the first admin. `data` is ignored by Git. Never use the data folder of a Toastable that people work with.

## While you work

| You changed | Do |
|---|---|
| `packages/server`, `packages/shared`, `packages/script-runner` | Start the server again. Node runs the TypeScript as it is, nothing is built |
| `packages/web` | Build the app again (second line above), then start the server again and load the page anew |
| Something in `packages/shared` that the app uses | Both |

Before you hand something over: `node tools/check-all.ts`. For the quick round in between see [Tests and checks](testing.md).

TypeScript is run by leaving out the types, so there are no `enum`s, no `namespace`s and no constructor parameters with `private`; imports end in `.ts`.

## Variables

| Name | For |
|---|---|
| `TOASTABLE_DATA` | The data folder, instead of `--data` |
| `TOASTABLE_PORT` | The port, instead of `--port` |
| `TOASTABLE_KEY_FILE` | A file outside of the data folder with the key for secrets: 32 random bytes as Base64 |
| `TOASTABLE_NO_PAUSE` | `install.cmd` doesn't wait for a key at the end |
| `TOASTABLE_PARENT_LISTENS` | Set by `packages/setup` for the server it started. Not for you |
| `TOASTABLE_BRINGS_UPDATES`, `TOASTABLE_LAST_UPDATE` | The same: where a downloaded version goes, and how the last update ended |
| `TOASTABLE_KEPT` | Set by `packages/setup` for the one that keeps a newer version running, below itself (decision 040). Not for you |
| `TOASTABLE_TEST_ONLY` | Set by tests. Never in use |

## When it doesn't work

| It says | Because |
|---|---|
| `This is Node 22…` or a syntax error at the first type | An older Node comes first in PATH. pnpm starts scripts with the Node it was installed with, so start tools with `node`, not with `pnpm` |
| `The app in the browser is not built, only the API answers` | The second line above is missing |
| The port is taken | Another Toastable, perhaps an installed one. `--port 4400` |
| The data folder is in use | One server per folder. The other one has to stop first |
| `The database has version …, this program knows …` | The folder was opened by a newer Toastable. Take the newer program or a backup |
| `The checks ask Git …` | You have a downloaded ZIP file. `git init` once |
| Tests fail only sometimes | The computer was busy. Run the file alone; if it still fails, it is real |
