# data

The one gate to all content. Only this folder and `db` touch the database. Everything that reads or writes records takes a `Gate` (`gate.ts`), which the access service builds from the acting user.

| Folder | Job |
|---|---|
| `cells` | One cell: check, convert, show, compare |
| `filter` | Does a record match |
| `calculation` | Computed fields: order, values, recalculation |
| `files` | Attachments and exports on the disk |
| `attachments` | Files in cells: upload, download, cleaning up |
| `looks` | Pictures for the look of bases, interfaces and forms |
| `exports` | CSV exports: writing, handing out, cleaning up |
| `comments` | Comments and reactions |
| `notifications` | Who is told what, the inbox, levels and following |
| `mail` | The mail server and waiting mails. Used by `src/mail`, which sends them |
| `accounts` | Users, sessions, links, groups, tokens, settings, audit log. Used by `src/accounts`, which checks the rights |
| `backups` | Copies of the whole installation, the pause after restoring one, warnings for admins. Used by `src/backup` |
| `memory` | Tables in use, and the `Stage`: all changes of one transaction on top of them |
| `records` | Creating, changing, deleting and restoring records, links, events |
| `structure` | Workspaces, bases, tables, fields and views, and their trash |
| `dependencies` | What uses a field, and what it uses. The warnings before deleting or changing one |
| `pages` | Interfaces and their pages: building, publishing, numbers and charts |
| `extensions` | Extensions of a workspace, their versions, and their places in bases |
| `forms` | Filling in forms, for people and by link, and the links |
| `viewLinks` | Looking at an interface by link, and the links |
| `moving` | Whole bases: packing, unpacking, snapshots |
| `overview` | How much is in which base, and what happens there |
| `query` | Reading records with a person's rights: query, one record, history, read limits |
| `access` | Grants, rules and places for the access service |

`opening.ts` is what the access service has to answer around every change that could open a table to people who have only an interface. `RecordStore.structure` asks by itself.

`revision.ts` makes the short text that tells one state of a field, a view or a group from another. A request can say on which state it builds (`docs/decisions/014-changes-at-the-same-time.md`).
