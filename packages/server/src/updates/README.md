# updates

What each version brought, and whether there is a newer one ([decision 023](../../../../docs/decisions/023-versions-and-own-changes.md)). Nothing here downloads or starts anything: installing is `packages/setup`.

| File | Job |
|---|---|
| `changelog.ts` | Reads `CHANGELOG.md`, strictly. Also for `tools/check-docs.ts` and `tools/build/notes.ts` |
| `news.ts` | What the page "What's new" shows of it, in the language of whoever asks (`docs/changes`), and whether the version is new to somebody |
| `project.ts` | Where the project lies, from `repository` in `package.json` |
| `releases.ts` | GitHub's list of releases: which count, and cleaning the text that others wrote |
| `updates.ts` | When to look, the request, and what is remembered of it |

Rules
- Without `repository`, or with the setting `askForUpdates` off, no request leaves the computer. A restored copy that waits for its admin doesn't look by itself either.
- The request goes through `WebClient` in `../moving/web`: one host, HTTPS, no redirect, small limits. It carries the name of the project and a user agent that is the same everywhere, nothing about this installation.
- Never use an address out of the answer. The one address that people get is made here from the version.
- Tests bring a server of their own (`UpdateAddresses`) and never ask the real one.
