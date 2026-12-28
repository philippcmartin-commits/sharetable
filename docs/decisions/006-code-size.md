# 006 Code size and navigation

Decided on 2026-12-25: no big mixed files, and a project that an AI can find its way around in.

**Limits** (in `tools/limits.ts`, checked with every run): 300 lines per code file, 250 per Markdown file, 240 characters per line under `src` and 400 elsewhere. Exempt are only generated files and tables of test cases, each listed there.

**Navigation.** `CLAUDE.md` is the map. Each folder has a short README that names every file in it; `tools/check-docs.ts` fails when a file is missing there or a README points to nothing. Decisions are one file each, so nobody reads all of them to find one.

**Two independent agents**
- *Code reviewer*: for every merged part. Gets the requirement and the code, not the author's opinion. Looks for errors, holes and rules that are not followed.
- *Optimizer*: after each larger part. Looks at what the build produces (size of each part, what loads at the start, duplicates), at start time, at files near the limit and at code that does the same thing twice.

Both report. Whoever leads the work decides and fixes, and writes what stays open into `docs/known-limits.md`.

**Budgets for the browser app**, measured compressed: 250 kB for the first screen. The code editor, charts, timeline and interface builder load when opened. The build fails above the budget.
