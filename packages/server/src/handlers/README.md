# handlers

One function per route in `packages/shared/src/api`. It takes the checked request, calls the part that does the work and shapes the answer.

| File | Job |
|---|---|
| `accounts.ts` | Accounts, sessions, groups, settings, tokens, "view as" |
| `sso.ts` | Signing in through a provider: there and back, what is connected, providers and rules |
| `ai.ts` | Settings for programs with an AI, instructions of a base, who was connected |
| `access.ts` | Roles, separate permissions, rules, lists of people, "why can they do that" |
| `structure.ts` | Workspaces, bases, tables, fields, views and their trash |
| `content.ts` | What handlers for content share: the store, the gate of a request, IDs from the path |
| `attachments.ts` | Uploading and downloading files |
| `exports.ts` | CSV exports, and what to do about interrupted ones when the server starts |
| `forms.ts` | Forms: filling in, links, and the public routes for strangers |
| `viewLinks.ts` | Looking at an interface by link and changing something there: the links, and the public routes for strangers |
| `tableLinks.ts` | Sharing tables by link in one step |
| `comments.ts` | Comments and reactions |
| `records.ts` | Query, one record, writes, history, bringing back a value |
| `notifications.ts` | Inbox, marks, levels, following |
| `status.ts` | How the server is doing, for whoever runs it |
| `updates.ts` | What each version brought and who may know, and looking for newer ones |
| `overview.ts` | The overview: which bases the person sees whole, and the totals of the server |
| `network.ts` | Who can reach the server |
| `mail.ts` | The mail server, its test and its log |
| `backups.ts` | Copies of the whole installation, and the pause after restoring one |
| `automations.ts` | Automations: drafts, publishing, switching, tests |
| `runs.ts` | The history of runs, run again, stop, clicks on buttons |
| `secrets.ts` | Secrets for scripts, and the special addresses they may reach |
| `pages.ts` | Interfaces, their pages, numbers and charts, buttons of a page |
| `sharing.ts` | The window "Share" of an interface |
| `extensions.ts` | Extensions of a workspace, what can be used of them in a base, and their places there |
| `airtable.ts` | Bases out of Airtable: the list, the dry run, the start |
| `duplicate.ts` | Copies of a table or a field |
| `syncs.ts` | Syncs between bases: the list, making, pausing, taking over, the log |
| `moving.ts` | Snapshots, moves and their reports |
| `movingIn.ts` | Imports from CSV and ZIP files, and a whole base as a ZIP file |
| `baserow.ts` | Imports from a Baserow server, and which servers in the own network may be read |
| `watched.ts` | `watchedAccounts`: tells the HTTP layer that a function has written its own audit entry |

Rules
- No access logic here. Reading and writing records needs a `Gate`, and the data layer refuses by itself.
- Each file exports one function that takes its context and returns the handlers, for example `accountHandlers(context)`.
- The audit entry of a route goes along in the first transaction of its handler. Call `note` before that or inside it. Work with an entry of its own says `auditItself` first, work that goes on after the answer `auditLater`.
