# baserow

A database of a Baserow server becomes a parcel. **No real server was ever asked.** Everything we believe about Baserow stands in `assumptions.ts`, from its public API description. Start at `read.ts`.

| File | Job |
|---|---|
| `assumptions.ts` | Paths, headers, limits, and the shape of every answer. Guesses are marked |
| `shapes.ts` | Reads an answer that can be anything into a shape, or says that it has another one |
| `server.ts` | `BaserowServer`: signs in, renews the session, asks for databases, fields, rows and views |
| `problem.ts` | `BaserowProblem`: what went wrong, for the person and for the end of the move |
| `look.ts` | What can be chosen and what would come along, without writing anything |
| `read.ts` | Writes the parcel |
| `fields.ts` | Fields that hold values: their type and options here |
| `computed.ts` | All fields of all tables together, because lookups, rollups and formulas need others |
| `formulas` | Formulas in our language |
| `cells.ts`, `digits.ts` | A row becomes a record. A number whose digits don't all fit is said |
| `files.ts` | Fetches files, without the login |
| `views.ts` | Views with their order, groups and columns, and what of them doesn't come along |
| `ids.ts` | IDs in the parcel, made of the numbers in Baserow |

## Rules

- **The token or the password is kept in memory only, until the move is over.** The password goes as soon as there is a session. Neither is in a log, a job, an error or the report.
- No sentence for people has anything in it that Baserow sent as an error.
- **Password fields are left out of the request for rows,** so their values never get here.
- Files come from the server itself, or from hosts that the person has agreed to. `look.ts` names them.
- The parcel has the numbers of Baserow (`counted`), before anything was left out. A database token sees no views, so then nothing is said about their number.
- Every option, sorting, group, colour or view that doesn't arrive as it was is an entry in the report.
- If a table can't be read, the whole move ends: half a base would look like a whole one.
- Only the public documentation of Baserow is a source. Never open its code.
