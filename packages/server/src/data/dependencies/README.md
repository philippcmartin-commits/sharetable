# dependencies

What uses a field, and what it uses itself (`docs/decisions/022-field-dependencies.md`). The list in the app, and the warnings before a field is deleted, changed or renamed, come from the same uses.

| File | Job |
|---|---|
| `read.ts` | `readDependencies`: the answer for one field. `usesOf`: everything around some fields. `PARTS`: who is asked |
| `warnings.ts` | `fieldWarnings`: the same as sentences |
| `uses.ts` | `Use`, `Part` and `Asking`: what every part gets and gives |
| `fields.ts` | Fields among each other, and the one that names the records of a table |
| `views.ts` | Views and forms of a table, and the forms behind links |
| `pages.ts` | Pages of interfaces, draft and published |
| `automations.ts` | Automations with the places in them, draft and running; names in scripts |
| `syncs.ts` | Both sides of syncs |
| `extensions.ts` | Extensions beside the tables |
| `rules.ts` | Access rules for fields and records |
| `looks.ts` | What the settings of a view, a page or an extension do with each field |
| `roles.ts` | The small list of what a thing does with each field, and what of it may be told |

## Rules

- A part finds everything, also what the person may not see, and says for each whether they may: `item` is null if not. Never leave something out silently.
- They get what they could open anyway. That something else is there is only said to people with `schema.manage` on the table of the field, and only as yes or no. For everybody else `hidden` is false, also if something is hidden.
- A line says that it goes on (`more`) only because of things this person is told.
- What can't be read but names the field counts as hidden, not as nothing.
- By ID is sure. A name in quotes in a script is a guess, and stays apart (`mayUse`).
- A new kind of thing that can name a field gets a file here and a line in `PARTS`. `test/dependencies/complete.test.ts` fails until it has one: it goes through all columns of the database and all shapes of saved settings.
- Settings are searched as text first, and only what names a wanted field is read. Without that a large base takes four times as long. `test/dependencies/measure.ts` measures it: with 500 fields, 300 views, 200 automations and 100 pages between 25 and 65 ms.
