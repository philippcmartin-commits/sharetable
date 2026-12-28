# Tests and checks

```bash
node tools/check-all.ts
```

runs everything and has to end without `FAIL`. It takes several minutes and wants a computer that isn't busy with something else. While you work, take single parts:

| | |
|---|---|
| Types | `node node_modules/typescript/bin/tsc -p tsconfig.json`, for the app `-p packages/web/tsconfig.json` |
| Tests of one folder or file | `node node_modules/vitest/vitest.mjs run packages/server/test/records` |
| One way through the app in a real browser | `node tools/check-flows.ts editing` (build the app first) |
| Sizes, borders between folders, unused things, documentation | `node tools/check-size.ts`, `check-borders.ts`, `check-unused.ts`, `check-docs.ts` in the same folder |
| Texts and their translations | `node tools/check-texts.ts`, after `node tools/build/words.ts` has printed what is missing. If a topic of the help changed: look at its translations, then `node tools/build/words.ts --help-seen <topic>` |
| Licences and known holes of packages | `node tools/check-licences.ts`, `node tools/check-holes.ts` |
| The file that people double-click | `node tools/build/trySetup.ts dist/ShareTable-Setup.exe`, a few seconds; `release.ts` makes it |
| An update from an older version, with data in it | `node tools/build/updateTrial.ts <folder or tag of the older one>`, about a minute |
| Ten people at once | `node tools/load/ten.ts`, see `tools/load/README.md` |

## Where tests stand

`packages/*/test`, in folders named like those in `src`. Ways through the app are in `tools/browser/flows`; a new one needs its name in `FLOWS` in `tools/check-flows.ts`.

Three kinds deserve a look before you add something:

- **`packages/server/test/everyRoute`** asks every route as every role, stranger and token. A new route doesn't compile without its example. What is expected is written by hand, never taken from the route.
- **`packages/server/test/pentest`** and `packages/server/test/attacks` hold what attackers tried. Whoever closes a hole leaves the attack there as a test.
- **Tests with random edits** compare the clever way with a slow and simple one.

## What makes a good test here

- It fails when the rule it stands for is broken. Break the code on purpose once and look.
- Real parts instead of made-up ones: a database in memory and the real store are quick enough.
- Its own temp folder, a free port on `127.0.0.1`, and both gone at the end.
- Invented data. No names, addresses or tokens of real people, ever.
- Rights: always also the person who may not, and the one who may only see a part. Hidden and missing have to look the same.
