# For coding agents

[CLAUDE.md](CLAUDE.md) is the map of this repository for every AI, whatever its name. Some programs load only this file, so read that one first: it says where things are, and which long files to look up in and not to read.

**Find things without reading files:**

```bash
node tools/find.ts password reset               # files about these words, best first
node tools/find.ts settleApprovals              # one function or type: where, who uses it, its tests
node tools/find.ts packages/server/src/access   # a folder in one line per file, or one file: what it gives, takes, who uses it
```

Then the `README.md` of the folder it names, then the two or three files. [ARCHITECTURE.md](ARCHITECTURE.md) says how a request travels, `docs/decisions` why things are as they are.

**Asked to install, set up or update ShareTable?** Follow [docs/developers/setup-for-ai.md](docs/developers/setup-for-ai.md). **Asked to add something?** Begin with [the recipes](docs/developers/recipes.md), and with [your own version](docs/developers/your-own-version.md) if it isn't meant for the project.

- `node tools/check-all.ts` has to pass. It says in words what is wrong and where.
- Small files: 300 lines of code, 250 of text. Split by topic.
- Never decide access yourself. Records are only read and written through a `Gate`.
- Use invented data in tests. Never put records, names, tokens or addresses of real people in the repository.
