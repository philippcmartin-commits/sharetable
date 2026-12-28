# airtable

Reads a base out of Airtable and writes it as a parcel (decisions 010 and 018). Nothing there is ever changed: every request to the Web API is a GET, and of its MCP server only the two tools that read are called. Start at `service.ts`.

| File or folder | Job |
|---|---|
| `service.ts` | `AirtableMoves`: the list of bases, the dry run, the start of an import |
| `look.ts` | The dry run: tables and the list of automations, no records |
| `read.ts` | `readBase`: the whole base into a folder, `parcel.json` last |
| `plan.ts` | What becomes of the tables. The dry run and the import use the same plan |
| `views.ts` | Views, as far as Airtable gives them |
| `schema.ts` | Tables, fields and views as Airtable describes them |
| `api.ts` | The Web API: addresses, pages, and what each refusal means |
| `token.ts` | The key, which can't be printed or saved |
| `ids.ts`, `loose.ts` | IDs that fit ours; reading answers whose form nobody promises |
| `fields`, `formulas`, `records`, `automations` | One topic each |

## Rules

- **The token** is in memory until the work is over. It is in no log, job, error, audit entry or report. A test searches the whole data folder for it.
- What Airtable doesn't give (interfaces, access, filters of views, forms, conditions of lookups, default values, the history, who made a record) stands in the report every time, also if nobody can know whether there was any.
- Answers are data of strangers. `loose.ts` only looks at own properties, and unpacking checks everything again.
- **What is read twice counts once.** The list of records can expire, and then the table starts again; its entries for the report are only kept when it is complete. Files are known by their ID, and so is why one could not be fetched: every cell that has it says so.
- **The numbers of Airtable go into the parcel** (`counted`), counted before anything is left out. Otherwise the report would agree although something was lost on the way.
- 4 requests a second, because Airtable takes 5 for each base and then refuses everything for half a minute.
- The address of a file is only good for some hours, so files come right after their page. If one is too old, its record is asked once more.
- How Airtable behaves is written down from its documentation and from memory. Nobody has tried it against a real account yet.
