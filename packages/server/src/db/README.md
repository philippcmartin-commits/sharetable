# db

The SQLite file: opening, migrations, transactions. Start at `open.ts`. `lock.ts` keeps a second process out of the data folder. `together.ts` lets the audit entry of a request ride along in whatever transaction the request opens; `savedAlone` is for work the request only sets off. `inTransactionWithoutTraces` overwrites what it replaces or removes, for secrets; if a backup is reading at that moment, `emptyOwedLog` does the rest afterwards. Only `src/db`, `src/data` and `src/app/dataFolder.ts` may import from here (`tools/check-borders.ts`).

SQLite writes into a log beside the file (WAL). `log.ts` lets a thread (`logThread.ts`) move it into the database, so that nobody who saves waits for that.

| File in `migrations` | Tables |
|---|---|
| `0001-accounts.ts` | users, sessions, links for invite and reset, groups, roles, grants, field and record rules, tokens, audit log |
| `0002-content.ts` | workspaces, bases, tables, fields, views, records, links, attachments, comments, events, interfaces, exports |
| `0003-automations.ts` | automations, versions, membership, schedules, runs, run steps, secrets |
| `0004-notifications.ts` | versions of comments, following, levels, notifications, mail choices, mail server, mails; more columns for comments |
| `0005-scripts.ts` | secrets again, now with who set them last; a check that the key belongs to the database |
| `0006-network.ts` | see the file: what the page "Network" keeps |
| `0007-ai.ts` | see the file: what the MCP server keeps |
| `0008-backups.ts` | name of this installation and whether it was restored, where backups go, their keys, how they went, warnings for admins |
| `0009-moving.ts` | moves, snapshots and the files they keep, reports of arrived bases; a mark for bases that are still arriving, and for people who only came as a name |
| `0010-duplicating.ts` | moves again, now also for copies of a table; marks for fields that are still arriving and for tables whose results are to be worked out again |
| `0011-syncs.ts` | syncs between bases, their pairs and fields |
| `0012-extensions.ts` | extensions, their versions (which a trigger keeps as they are), their places in bases |
| `0013-secret-sharing.ts` | who may use a secret, and which scripts were allowed to; everything that names one now is allowed |
| `0014-token-tables.ts` | single tables that a token may use, with its rights there |
| `0015-languages.ts` | the language of a person |
| `0016-sso.ts` | providers people sign in with, whose account there is whose, who is on the way there; with which provider a session began |
| `0017-mail-links.ts` | mails again, now also with links and to people without an account; a second secret for the link in a mail |
| `0018-automation-mail.ts` | emails of automations and their receivers, how much each automation has sent, messages of automations and who read them; mails again, now also to addresses and with a mark that they were handed over |
| `0019-access-news.ts` | who was given which role or permission, for the inbox |
| `0020-sync-names.ts` | links of a copy that follow names, and what each name stands for |
| `0021-view-links.ts` | links to look at an interface, approvals (decision 031) |
| `0022-sharing.ts` | inviting people to interfaces, people from outside (decision 032) |
| `0023-looks.ts` | the look of bases and interfaces, and the pictures for looks (decision 037) |
| `0024-changing-by-link.ts` | links that let people without an account change something (decision 034) |
| `0025-time-zones.ts` | in which zone a copy shows its times; existing copies get that of their source (decision 035) |
| `0026-ready-accounts.ts` | the account that an invite leads to, if it was set up already |

`ownSteps` is for people who change their copy, and stays empty here. `runOwnSteps.ts` runs what is in it after the migrations, remembers names in `ran_own_steps`, and refuses whatever reaches beyond tables that begin with `own_` (decision 023). A table of the project never has such a name.

Rules: `inTransaction` takes a function without `await`. Values are bound with `?`. `0001` to `0010` were given out with version 0.1.0, `0011` to `0020` with 0.2.0, `0021` and `0022` with 0.3.0. They are never changed again; every change is a new one.
