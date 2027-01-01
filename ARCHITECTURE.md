# Architecture

Toastable is one Node process with one data folder. People use it in the browser. There is no other service. How it gets onto a computer, stays running and is updated: `packages/setup`. If an admin enters a mail server, it sends emails there (`packages/server/src/mail`).

```
browser ── HTTP + WebSocket ──► http / live ──► data (the one gate) ──► SQLite file
                                                  ▲        │
                              access rules ───────┘        └─► events ──► automation matcher ──► runs
                                                                                                  │
                                        script runner (child process, isolated-vm) ◄──────────────┘
```

## The path of a change

1. A route from `packages/shared/src/api/routes.ts` validates the request and builds an `Actor`.
2. The data layer asks the access service for a `TableAccess`: permissions, access per field, record filters.
3. In one transaction it checks the change, converts values, writes cells and links, recalculates every dependent computed field in all tables, and writes one event per changed record. The event has old and new values, the new revision, the cause and, if an automation is active on the table, the whole record afterwards.
   People who are told of it get their notification in the same transaction, IDs only (decision 013).
4. After the commit, live updates go out. Each recipient's own `TableAccess` decides what they get.
5. The matcher reads events after its cursor. In one transaction it updates the stored membership, adds runs and moves the cursor. After a crash it continues there, and the unique `start_key` of a run makes a second start impossible.
6. The queue starts runs. A step that writes records saves its result in the same transaction as the records, so a restarted server continues after the last finished step.

## Decisions

| Nr. | Topic | In one line |
|---|---|---|
| 001 | [Storage](docs/decisions/001-storage.md) | Records as JSON in SQLite, open tables in memory, filters run in code |
| 002 | [Access rules](docs/decisions/002-access-rules.md) | How roles, groups, field and record rules combine |
| 003 | [Script isolation](docs/decisions/003-script-isolation.md) | `isolated-vm` inside a restricted child process |
| 004 | [Automation engine](docs/decisions/004-automation-engine.md) | Event order, restarts, loops, one run after the other |
| 005 | [Dependencies](docs/decisions/005-dependencies.md) | What Node already has, licences, sizes |
| 006 | [Code size and navigation](docs/decisions/006-code-size.md) | Limits, READMEs, reviewers |
| 007 | [Files](docs/decisions/007-files.md) | Always a download, how long unused files stay, files before their record |
| 008 | [Open source and AI](docs/decisions/008-open-source-and-ai.md) | MCP server inside Toastable, with the rights of the token; what to do before publishing |
| 009 | [Hosting](docs/decisions/009-hosting.md) | One program, one folder; Docker is optional |
| 010 | [Moving in](docs/decisions/010-moving-in.md) | Import from Airtable, Baserow and others through one format, with a comparison at the end |
| 011 | [App in the browser](docs/decisions/011-app-in-the-browser.md) | Windows of an open list for big tables, writing, undo, no UI libraries |
| 012 | [Snapshots](docs/decisions/012-snapshots.md) | Going back to an earlier state of a base |
| 013 | [Comments and notifications](docs/decisions/013-comments-and-notifications.md) | Who is told what, emails without contents, versions of a comment, bringing back a value |
| 014 | [Changes at the same time](docs/decisions/014-changes-at-the-same-time.md) | What happens when two people change the same thing |
| 015 | [Automations in the app](docs/decisions/015-automations-in-the-app.md) | Who builds them sees the whole base; drafts, tests, trash |
| 016 | [Scripts](docs/decisions/016-scripts.md) | Who may write them, functions, fetch, secrets and their key |
| 017 | [Interfaces and forms](docs/decisions/017-interfaces-and-forms.md) | The door in a request, drafts, kinds of pages, forms and their links |
| 018 | [Moving, backups, installing](docs/decisions/018-moving-backup-installing.md) | Parcels, readers, snapshots, backups, updates, opening the network |
| 019 | [Programs with an AI](docs/decisions/019-programs-with-an-ai.md) | The door `/mcp`, tools that only call routes, groups, marks in history and audit log |
| 020 | [Syncs between bases](docs/decisions/020-syncs-between-bases.md) | A table kept in another base, one way or both, with the rights of its keeper |
| 021 | [Extensions](docs/decisions/021-extensions.md) | Own React parts with Tailwind, in a closed frame, shared in a workspace |
| 022 | [Field dependencies](docs/decisions/022-field-dependencies.md) | What uses a field and what it uses, from one list, cut to what the person may see |
| 023 | [Versions and own changes](docs/decisions/023-versions-and-own-changes.md) | Numbers, updates that never come by themselves, and how changes of one's own survive them |
| 024 | [Sharing secrets](docs/decisions/024-sharing-secrets.md) | Who may use a secret in scripts, and why a script needs a permission for each |
| 025 | [Languages](docs/decisions/025-languages.md) | English, German and French; the English text is the key, a check finds what is missing |
| 026 | [Tokens for chosen tables](docs/decisions/026-tokens-for-tables.md) | What a token may do in each table, where the cut is made, and the ways around it |
| 027 | [Signing in with the account of another provider](docs/decisions/027-sign-in-through-a-provider.md) | OpenID Connect: whose account it is, the way through, and what is tested |
| 028 | [Invites and new passwords by mail](docs/decisions/028-links-by-mail.md) | When links are mailed, what a stranger can ask for, and who gets none |
| 029 | [Automations that tell people](docs/decisions/029-automations-tell-people.md) | Who may let an automation send emails, values as text, limits, once, and what a notified person reads |
| 030 | [Guided setup](docs/decisions/030-guided-setup.md) | One file to double-click, the link to join, the desktop app |
| 031 | [Sharing interfaces](docs/decisions/031-sharing-interfaces.md) | Inviting to one interface, a link to look at it and who it stays open for, ways to an address on the internet (built in 0.5.0, see [public addresses](docs/guides/public-address.md)) |
| 032 | [Sharing with people](docs/decisions/032-sharing-with-people.md) | Inviting people to an interface, a base or a workspace |
| 033 | [Error reports](docs/decisions/033-error-reports.md) | A person sends them with their own mail; what may be in one, and why nothing else can get in |
| 034 | [Changing something by link](docs/decisions/034-changing-by-link.md) | What people without an account can change, sharing tables in one step, threats and what was decided for each |
| 035 | [Time zones](docs/decisions/035-time-zones.md) | Which clock a time is shown on, why a synced copy names a zone, and who is asked |
| 036 | [Buttons and conditions](docs/decisions/036-buttons-and-conditions.md) | What a button may open, and what "show only if" is for people (looks) and for strangers with a link (a right) |
| 037 | [Looks](docs/decisions/037-looks.md) | Colours, logos and pictures of forms, interfaces and bases, and which files may be one |
| 038 | [On a rented server](docs/decisions/038-on-a-server.md) | One command that prepares a Linux server, and why the setup only shows the way |
| 039 | [The name](docs/decisions/039-the-name.md) | Why ShareTable became Toastable, and what stays readable under the old name |
| 040 | [Updates by a click](docs/decisions/040-updates-by-a-click.md) | What is signed and with which key, who checks it, and how a version replaces the one that runs |

## Who may import what

Server folders from top to bottom: `app`, `handlers`, `mcp`, `http`, `live`, `updates`, `moving`, `automation`, `syncs`, `mail`, `backup`, `network`, `sso`, `accounts`, `access`, `data`, `formula`, `language`, `outgoing`, `time`, `db`. A folder never imports from one above it. `shared` depends on nothing but zod. `tools/check-borders.ts` fails the build otherwise.

`access` sits above `data` because it reads grants through it. The data layer gets the finished `TableAccess` handed in and refuses to work without one.

## Live editing

- A save sends only the changed fields. Two people who edit different fields of one record both keep their change.
- For the same field the last save wins, unless the client sends `ifRevision`; then the second one gets `conflict` and sees both values. The app always sends it for long text.
- Undo writes the old value back through the same path, as a new change, and only if the field still has the value the user gave it.
- Open screens name what they show and get the changed records over the WebSocket, or a hint to fetch again. After a lost connection the app fetches again; nothing is sent later. See `packages/server/src/live/README.md`.

## Where files live

| Place | Content |
|---|---|
| App folder | Program and its own Node, replaced by updates |
| Data folder | `toastable.db`, `encryption.key`, `lock`, `attachments`, `snapshots`, `exports`, `moving` (only while something moves in or out; a start empties it), `backups` (only while a copy is made; the copies are in the folders an admin chose), `logs` |

The two are separate, so an update can never overwrite data.
