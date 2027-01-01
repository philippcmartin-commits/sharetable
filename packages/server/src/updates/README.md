# updates

What each version brought, and whether there is a newer one ([decision 023](../../../../docs/decisions/023-versions-and-own-changes.md)). With a click it is downloaded here and put in place by `packages/setup` ([decision 040](../../../../docs/decisions/040-updates-by-a-click.md)).

| File | Job |
|---|---|
| `changelog.ts` | Reads `CHANGELOG.md`, strictly. Also for `tools/check-docs.ts` and `tools/build/notes.ts` |
| `news.ts` | What the page "What's new" shows of it, in the language of whoever asks (`docs/changes`), and whether the version is new to somebody |
| `project.ts` | Where the project lies, from `repository` in `package.json` |
| `releases.ts` | GitHub's list of releases: which count, and cleaning the text that others wrote |
| `signed.ts` | The signed file of a release: what stands in it, and whether it counts. Also for `packages/setup` and `tools/build` |
| `installing.ts` | Downloads a version, checks it, and hands it to the program above this server |
| `updates.ts` | When to look, the request, and what is remembered of it |

Rules
- Without `repository`, or with the setting `askForUpdates` off, no request leaves the computer. A restored copy that waits for its admin doesn't look by itself either.
- The request goes through `WebClient` in `../moving/web`: few hosts, HTTPS, small limits; only files of a release may lead from one of them to another. It carries the name of the project and a user agent that is the same everywhere, nothing about this installation.
- Never use an address out of the answer. The one address that people get, and those of the files, are made here from the version.
- Tests bring a server of their own (`UpdateAddresses`) and never ask the real one.
