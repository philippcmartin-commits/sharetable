# api

The HTTP contract. Start at `routes.ts`; the entries are in `routes/`, one file per topic.

- `routeTypes.ts` what a route must declare: guard, whether tokens may use it, password confirmation, audit entry, size of the body (`BODY_LIMITS`), schemas.
- `records.ts` request and answer shapes for records, `recordLimits.ts` batch size and read limits. `lists.ts` the same for long lists on a screen. `comments.ts` the same for comments and reactions, `exports.ts` for CSV exports. `errors.ts` every error code with its status.
- `automations.ts` automations, their runs, clicks on buttons and what the inbox says about failed runs.
- `sharing.ts` sharing an interface: who it is for, the limits of a client, and what a plan would open (decision 032).
- `pages.ts` interfaces, their pages, and `doorSchema`, the way through a page. `forms.ts` filling in forms, and links to them (decision 017).
- `pictures.ts` addresses of the pictures of a look (decision 037).
- `tableLinks.ts` sharing tables by link in one step (decision 034).
- `viewLinks.ts` looking at an interface by link (decision 031) and changing something there (decision 034), and `viewLinkLimits.ts` its numbers, without schemas for the browser.
- `extensions.ts` extensions of a workspace, and where they stand in a base (decision 021).
- `movingIn.ts` imports from files, and a base as a ZIP file. `baserow.ts` imports from a Baserow server, `airtable.ts` from Airtable (decisions 010 and 018).
- `moving.ts` snapshots, moves and what the report says (decisions 012 and 018).
- `syncs.ts` syncs between bases, their log, and what a table says about its sync (decision 020).
- `scripts.ts` secrets for scripts and the special addresses they may reach.
- `ai.ts` programs with an AI: groups of tools, instructions, connections. `jsonSchemas.ts` large shapes as JSON Schema for them (decision 019).
- `notifications.ts` inbox, levels and following, `mail.ts` the mail server and its log (decision 013).
- `sso.ts` signing in through a provider, and what admins set for it (decision 027). `ssoLimits.ts` the same without schemas, for the browser.
- `network.ts` who can reach the server (decision 018). `joinLink.ts` the link that brings another computer here (decision 030).
- `overview.ts` how much is in which base, and what happens there.
- `status.ts` how the server is doing, for whoever runs it.
- `updates.ts` what each version brought, and whether there is a newer one (decision 023).
- `backups.ts` copies of the whole installation, and what the server warns its admins of (decision 018).

- `live.ts` messages over the WebSocket for open screens, `liveLimits.ts` its limits and close codes. It is not in `routes.ts`.
- `appPaths.ts` which addresses belong to the app in the browser.
- `pageAddress.ts` the address of a page of an interface, and the two addresses beside the app that the browser has to know.
- `settings.ts` settings of the installation with their defaults.
- `answers.ts` what every route answers when it works. The handlers and the app are checked against it. `accounts.ts` has the shapes for accounts, users and tokens.
- `tokens.ts` making and changing API tokens, and how chosen tables are listed (decision 026).
- `access.ts` what the routes for roles, rules and people answer.
- `dependencies.ts` what uses a field, and what it uses (decision 022).
- `structure.ts` what the routes for workspaces, bases, tables, fields, views and trash answer.

Rules: no route without a guard. `signedIn` needs a reason. Hidden and missing objects give the same answer (`notFound`).
