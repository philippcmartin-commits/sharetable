# api

`@sharetable/extension`: what the code of an extension can import. `index.ts` has all of it. What people and AIs read about it is `../typings/extension.d.ts` and `docs/extensions.md`; `../../typesMatch.ts` fails to compile when the types there are no longer those of this folder.

| File | Content |
|---|---|
| `index.ts` | Everything an extension can import |
| `useRecords.ts` | Lists of records that stay up to date |
| `changes.ts` | Creating, changing, deleting, and opening a record in the app |
| `around.ts` | Tables, fields, rights, settings, the person, light and dark |
| `values.ts` | A value as text, without a browser |
| `CellValue.tsx` | Draws the value of any field |
| `files.tsx` | Previews of files, and opening one in the app |
| `parts.tsx` | Button, Input, Select, Dialog |
| `look.css` | How these look, in a layer below the classes of Tailwind |

A change here is a change for every extension that somebody has written: add, but don't rename or take away.
