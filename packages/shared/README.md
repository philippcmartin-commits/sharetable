# shared

Contracts used by server, browser and script runner. No logic that needs a database, Node or a browser.

| Folder | Content | Start at |
|---|---|---|
| `src/model` | IDs, field types, cell values, filters, views, pages, events | `fields.ts` |
| `src/matching` | Whether a record or the answers of a form match a filter, and how a cell reads | `filter.ts` |
| `src/csv` | Reading CSV files and pasted text: encoding, separator, types, how numbers and days are written | `parse.ts` |
| `src/access` | Permissions, roles, rules, the acting user | `permissions.ts` |
| `src/automation` | Triggers, steps, expressions, runs, script protocol | `steps.ts` |
| `src/extensions` | Extensions: `extension.json`, files, messages between app and frame | `messages.ts` |
| `src/api` | Error codes, request schemas, the route list | `routes.ts` |

Rules: schemas are zod, types are inferred from them, never written twice. Changing a stored shape needs a migration in `packages/server/src/db/migrations`.
