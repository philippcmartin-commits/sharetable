# Toastable

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/wordmark-dark.png">
  <img src="brand/wordmark.png" alt="A table with a slice of toast and a free chair, and the name Toastable" width="420">
</picture>

A database for teams that runs on your own computer: tables, views, forms, pages, automations and scripts, with rights down to the single field. One program and one folder with the data. No cloud, no account with anybody, no fee per person.

> **An open experiment, and not everything is tested yet.** About 10,000 automatic tests and more than 80 ways through the app in a real browser pass on Windows, and the tests also run on Linux and Mac. But nobody has worked with it day by day yet, and some parts have never met the real thing, such as signing in with Microsoft or Google. Try it with data you can afford to lose, set up backups, and read [what is not there or not tried](#what-is-not-there-or-not-tried).

Until 0.5.0 it was called ShareTable.

## What it does

- **Tables** with text, numbers, dates, choices, people, files, links to other tables, lookups, rollups and formulas. Shown as a grid, board, calendar, gallery or timeline, with filters, sorting, groups and colours.
- **Working together:** changes appear on the other screens at once. Two people in the same record don't silently overwrite each other. Comments, mentions, notifications, and a history of every record from which you can bring a value back.
- **Rights:** roles for a whole workspace or a single base, groups, and rules for single tables, fields and records. What somebody may not see never reaches their browser. "View as" shows the app the way somebody else sees it.
- **Syncs:** a table that stays up to date in another base, one way or both ways, with only the fields and records you choose.
- **Signing in** with a password and a second factor, or with an account that people have elsewhere: Microsoft Entra, Google, Okta, Keycloak, Authentik or another provider that speaks OpenID Connect.
- **Languages:** English, German and French. Everybody chooses their own, and numbers and dates follow it.
- **Interfaces and forms:** pages for people who shouldn't see the tables behind them, and forms that also work by link.
- **Automations and scripts:** when a record changes, at a time or on a button. Scripts in JavaScript run apart from the server.
- **Extensions:** screens of your own as pages or beside the tables, written with React and Tailwind in the app itself, also by an AI. See [writing extensions](docs/extensions.md).
- **Snapshots and backups:** go back to an earlier state of a base, and copy everything to another disk, encrypted if you like.
- **Overview:** for whoever looks after the bases, one page with their records, the space they take and what is happening in them.
- **For your AI:** an MCP server is built in, so an assistant can work with your tables, with no more rights than its token has. See [connecting an AI](docs/connecting-an-ai.md).

## Installing

**Never set up a server before?** [Start here](START-HERE.md): ten minutes, step by step, without technical words.

| Your computer | Download |
|---|---|
| Windows 10 or 11 | [Toastable-Setup.exe](https://github.com/philippcmartin-commits/toastable/releases/latest/download/Toastable-Setup.exe) |
| Mac with Apple's own chip | [Toastable.dmg](https://github.com/philippcmartin-commits/toastable/releases/latest/download/Toastable.dmg) |
| Linux | [Toastable-Setup.run](https://github.com/philippcmartin-commits/toastable/releases/latest/download/Toastable-Setup.run), or [for ARM processors](https://github.com/philippcmartin-commits/toastable/releases/latest/download/Toastable-Setup-arm64.run) |

Windows and Mac warn that they don't know who made it, because no company has signed these files. Their SHA-256 sums stand at each [release](https://github.com/philippcmartin-commits/toastable/releases/latest). Later versions come with a button in the app, and those are checked for a signature of this project.

Everybody else only needs a browser. The steps are in [Installing Toastable](docs/guides/installing.md).

At first only the computer it runs on can reach it. For people anywhere, see [An address on the internet](docs/guides/public-address.md). [Letting other devices in](docs/guides/other-devices.md) explains how to open it to your network, and [on a server](docs/guides/on-a-server.md) how to run it on a rented one, also with Docker. People from outside see only what is theirs: [Giving clients their own interface](docs/guides/client-access.md) says how to share one with them, and [A dashboard for your clients](docs/guides/client-dashboard.md) has an example to start from.

## From the source

You need [Node 26](https://nodejs.org) and pnpm. `node tools/doctor.mjs` says what is missing.

```bash
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
node packages/server/src/app/main.ts start --data ./data
```

It prints an address with a code in it. Open that to create the first admin. To look around with invented data instead, run `node tools/browser/demo.ts`; everything is deleted when it stops.

**Let your AI do it:** open this folder in a coding agent and say "Set up Toastable, follow docs/developers/setup-for-ai.md". It asks before it installs anything, and the password of the admin stays yours.

## Changing it, also with an AI

The code is meant to be changed, by people and by coding agents:

- [For developers](docs/developers/README.md): getting started, recipes, API, tests, releases, and how to keep changes of your own through updates.
- [CLAUDE.md](CLAUDE.md) is the map: where things are, the commands, the rules. Every larger folder has a `README.md` that names its files.
- No code file has more than 300 lines, and each has one topic.
- [ARCHITECTURE.md](ARCHITECTURE.md) follows a change from the browser to the disk. `docs/decisions` says why things are as they are.
- `node tools/check-all.ts` tells whether everything still works: types, tests, limits, licences and ways through the app in a real browser. It takes a few minutes and needs Chrome or Edge.

## What is new

[CHANGELOG.md](CHANGELOG.md). An update never comes by itself, and keeps your data.

## Safety

[SECURITY.md](SECURITY.md) lists what is protected from whom, how, and which test proves it, and says openly what can't be prevented. Three things to know at once:

- Whoever may read a record can copy it from the screen.
- Scripts are kept apart from the server, but that is no guarantee against a hostile author. Give the right to write them only to people you trust.
- The same goes for extensions: they run closed off in the browser, with the rights of whoever opens them.

## What is not there or not tried

- **Used by people on Windows only.** On Linux and Mac, GitHub's computers install it, repair it, start it and run the tests. They also update it by a click. All of it passes for 0.8.0, on Linux also set up as a rented server. Docker was never tried.
- Made for a team, not for thousands of people: tried with ten people at once and 50,000 records in a table. A table of 50,000 records works, but changing something that all of them show makes everyone wait for a few seconds.
- Signing in with Microsoft, Google, Okta, Keycloak or Authentik is built and [described](docs/developers/sso.md), but nobody has tried it with a real one. No SAML.
- No webhooks, no triggers from outside.
- The app and its help speak English, German and French. The guides in `docs` are in English only.
- Excel files can't be read, only CSV files made from them.

The whole list is in [what was tried, and known limits](docs/known-limits.md). What may come next is on the [roadmap](ROADMAP.md).

## Helping

[CONTRIBUTING.md](CONTRIBUTING.md) says how to report a fault and how to send a change. Security holes are [reported privately](SECURITY.md#reporting-a-security-hole).

## Licence

[MIT](LICENSE): use it, change it, pass it on and sell it, as long as the licence and its copyright line stay in it. The packages inside have licences of their own; their texts are in `LICENCES.txt` of the installed program.
