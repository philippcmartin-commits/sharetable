# Contributing

Thank you for wanting to help. People and coding agents are both welcome, and the same rules hold for both.

**Found a security hole?** Please don't open an issue. [How to report it privately](SECURITY.md#reporting-a-security-hole).

## Reporting a fault

Open an issue on GitHub with:

- what you did, step by step
- what you expected, and what happened instead, with the exact words of a message
- the version (in the menu at your name, "What's new"), your system and your browser

Use invented data in texts and pictures. Never post passwords, tokens, real records, a backup, or an address with `/setup#`: everybody can read issues.

## Suggesting something

Look at the [roadmap](ROADMAP.md) and the [known limits](docs/known-limits.md) first. In an issue, tell what you are trying to do, and not only which button you miss. For anything larger than a repair, ask before you build it, so that nobody works for nothing.

## Changing the code

1. [Getting started](docs/developers/getting-started.md) sets everything up. [CLAUDE.md](CLAUDE.md) is the map and has the rules, and [recipes](docs/developers/recipes.md) lead through common changes.
2. One topic for each pull request. Say what changes for the people who use it, and why.
3. Every change comes with tests. A repair comes with a test that fails without it.
4. All checks have to pass:

   ```bash
   node tools/check-all.ts
   ```

   GitHub runs them again on Windows, Linux and Mac.
5. What people notice gets a line in [CHANGELOG.md](CHANGELOG.md) under "Not released yet".

A few things that surprise people:

- A code file has at most 300 lines.
- A released step of the database is never changed. A new one is added.
- New packages only under MIT, Apache-2.0, BSD or ISC, with an exact version and a reason in `docs/decisions`.
- No code from projects whose licence doesn't allow it here, even if an AI wrote it down for you.
- What was decided, and why, stands in `docs/decisions`. To change one of these, talk about it first.

If an AI wrote the change, read all of it and try it yourself before you send it. You answer for it.

## Licence of what you send

ShareTable is under the [MIT licence](LICENSE). What you contribute comes under the same one, so send only what you may give away like that.
