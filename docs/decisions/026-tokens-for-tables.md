# 026 Tokens for chosen tables

A token was made for whole bases, and either read or wrote in all of them. Now whoever makes one can choose, for each base, all tables or single ones, and for each single table what the token may do there. The rules for tokens in 002 and for programs with an AI in 019 stay.

## What a token holds

| Part | Counts for |
|---|---|
| `baseIds`, with `canWrite` and `canWriteScripts` | bases with **all** tables, also those that are made later. As before |
| `tables`: a table and its rights | single tables. Their base is not in `baseIds` |

A base is in one of the two, never in both. The two lists are kept apart so that a mistake makes a token smaller: code that forgets `tables` finds a token without them, and not one for the whole base. Tokens from before have no `tables` and keep exactly what they had. (Step 14 of the database: `api_token_tables`.)

The rights in a chosen table:

| Right | Gives, as far as the person has it | Needs |
|---|---|---|
| `read` | records, fields, views, history | |
| `create` | new records | |
| `change` | values of records, clicks on buttons | `read` |
| `delete` | records to the trash, and back | `read` |
| `comments` | reading and writing comments | `read` |
| `files` | opening files; adding them together with `change` | `read` |
| `structure` | fields, views and forms of this table, its name | `read` |

The screen offers "Only read" (`read`), "Read and write" (`read`, `create`, `change`, `delete`) and "Only add" (`create`), and every right on its own.

**A cut, never a grant.** What counts is what the person may do at that moment **and** what the token holds. So a token may name more than its owner has; it gives nothing until they have it.

**Only for whole bases:** making tables, automations, scripts, interfaces, pages, and the instructions for an AI. They reach across tables: an automation reads and writes everywhere in its base. For a token with chosen tables they answer as for a person who has a role on one table and none on the base.

## Where the cut is made

In the access service (`access/who.ts`), the one place that turns an actor into rights. `limit` gets the permission and the place. In a base with chosen tables it refuses everything that isn't in a chosen table, and in a chosen table everything that its rights don't name. `access/table.ts` builds the `TableAccess` from that, and the data layer knows nothing else. No route decides anything by itself.

The actor of a request carries the lists, and the stored token is read again: only what is in both counts, so neither can widen the other.

Three things need more than a permission, so `TableAccess` says them:

- `withoutComments`: no right `comments`. The same mark that pages use.
- `withoutFiles`: no right `files`. The names of files stay visible as values; opening, adding and changing them is refused, and so is duplicating a field with files, because that makes new ones. It counts for the table that is asked and for the table a looked-up file comes from.
- `addsOnly`: see below.

## Adding without reading

"Only add" is for a form on a website or a device that reports something. There, reading must not come back through the answer:

- The answer to `createRecords` has `added` with the ID and the fields exactly as they were sent, and no `records`. No number, no time, no defaults, no formulas.
- The table is described with the fields that can be filled, without views, hidden and computed fields.
- Every other route of the table answers as if it weren't there. So updating, matching and undoing don't work, and neither do comments or files.
- The rules for records of the **person** still count: a record that they couldn't see themselves is refused, as always.
- Link fields can be filled if the token reads the other table. People can only be named if it knows the people of the base, which takes a table there that it reads, or a whole base.

## Ways around it

"As without the table" means: as for a person who has no role on that table (002). That was built and tested before; the token uses the same path.

| Way | How it is closed |
|---|---|
| Asking by ID | The same answer as for a table that never existed |
| `readBase`, OpenAPI, tools of an AI | Only chosen tables, only the operations that work there |
| Links to a closed table | Shown as without the table: no records, no names. The field can't be changed, also if it has no other side |
| Lookups through a closed table | Hidden or empty, as without the table |
| Filter, sort, search, match, views, formulas | Can't use a field that is closed; the error doesn't name it |
| History, trash, restoring | Cut by the fields and records that are open now; the trash of a closed table doesn't exist |
| Comments and files | Through their record, with the marks above |
| Making a link field to a closed table | "This table does not exist" |
| Automations, runs, interfaces, a page as a door | Refused for the whole base. Pages never took tokens |
| Syncs (020) | No route takes tokens. A copy says where it comes from only if the source is open to the same actor, which a token in another base isn't |
| "Show dependencies" (022) | Names only what is in chosen tables, and nothing for a token that only adds |
| Extensions (021), secrets (024), exports, live messages, notifications | No route takes tokens, and the permissions are refused as well |
| The same request again (`Idempotency-Key`), an old cursor | Read again with the rights of now; a cursor belongs to one token with its lists |
| A new table | Isn't in the token. Somebody has to choose it |
| A deleted table | Nothing works. After restoring it, the token has it again. Deleted for good, its row goes too; that never turns into "all tables" |
| The owner loses a right, `token.create` or the account | Counts at once, as before |

## What can't be closed

**Rollups and formulas are stored for everybody (002).** A field of a chosen table can hold a sum or a text that comes from a table that isn't chosen. The screen says so where the tables are chosen. A field rule for the person hides such a field, for the token as well.

Smaller hints, the same as for a person without the table: the ID of the other table in the options of a link field, the ID of the field behind a lookup or rollup, the names of these fields themselves, "this name is taken" and that a record is already linked elsewhere. With `structure` also *that* something closed uses a field, without its name or kind: otherwise a program would break it without knowing. Deleting a record also takes it out of the links on the other side. A new or changed record can start automations, which then work with their own rights.

## Changing a token later

`PATCH /me/tokens/:tokenId`, only for its owner and signed in, never with a token. The secret stays.

- **Less** counts at once, without the password.
- **More** needs the password again, like making one: another base or table, another right, all tables in place of single ones, writing, scripts, a later end or none. What is compared is the stored token, not what the screen believed.
- What is added is checked as when making a token. What was there before isn't checked again, so a token can always be made smaller, also by somebody who has lost rights since.
- A base or table that is in the trash isn't on the screen. If the list is saved while it is there, the token loses it.

## Who sees what

The owner sees names and rights of the tables; a table that they can't open any more has no name. Whoever manages the settings sees what the tokens of programs with an AI may do, with names only of what they may open themselves. The audit log has the IDs and rights, for making and for changing.
