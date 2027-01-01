# 023 Versions, updates and own changes

Toastable goes on being developed, and people change their own copy, often with an AI. Both have to go together.

**Numbers.** `0.3.0` brings something new, `0.3.1` only repairs. Whoever wants calm stays on a line such as `0.3` and takes only its repairs. The newest line gets every repair; the one before it gets repairs of security holes and lost data. The app says which version runs. `CHANGELOG.md` says for people what is new, what changes for them, and which step of the database it brings.

**An update never comes by itself.** An admin can switch on that Toastable asks the project's page once a day whether there is a newer version (a box at the first account, ticked and with a word about what GitHub sees; off in installations from before 0.8.0; the request holds nothing about the installation, but the page sees its address, as with every visit). Then it shows the number and what is new. An admin presses **Update** (decision 040), or somebody downloads and starts it: the database is copied first, and if the new version doesn't run, the old one comes back (decision 018). There is no way back to an older version except with the backup from before.

**Three ways to have something of one's own**, from easy to laborious:
1. **Inside the app:** extensions (021), scripts, automations, programs through the API or MCP. They are data, so every update leaves them alone. This is the first choice.
2. **Taking over one new feature** without the rest: only for what brings no step of the database. `CHANGELOG.md` names the commits of each feature. With a step of the database the way is the update to that version, because the steps build on each other.
3. **Changing the source** on a branch of one's own, and merging each release into it. Small files and the checks make that bearable, also for an AI.

**Own steps of the database stand apart.** One number counts the steps of the project (`user_version`). An own step with the next free number would make a later update believe that it had run already, and it would be left out without a word. So own steps lie in a folder of their own beside the migrations, have names instead of numbers, are remembered in a table of their own, run after those of the project, and only make or change tables that begin with `own_`. A check refuses anything else. An own table refers to records by ID and without a foreign key into the project's tables, so no update trips over it. Backups hold them; ZIP files and snapshots of a base don't. That table, `ran_own_steps`, is made by the code that runs own steps and not by a step of the project: so a database without own steps has no trace of them. It also keeps a sum of each step, and one that was changed after it ran is refused at the start, because the database would no longer be what the source says. SQLite itself is asked what each statement is about to do, so the check doesn't depend on how a statement is written.

**A program that lacks an own step** which the database has starts all the same: it leaves the table alone. So one can go back from an own version to the project's, and forward again.

**What is promised between versions:** the data, the API under `/api/v1`, the functions of scripts and of extensions, and the format of parcels. If one of these must change, the old way works for one more line and the log of changes says so. What isn't promised: the inside of the source.
