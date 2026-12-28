# 012 Snapshots of a base

Decided on 2026-12-25. Built next to backups and import, which need the same work: the server in `packages/server/src/data/moving`, the screens in `packages/web/src/moving`.

A **snapshot** is one base as it was at a moment: tables, fields, views, records, links and references to files, interfaces, automations and scripts. A **backup** is the whole installation, encrypted, for the day the disk breaks. Neither replaces the other.

## What people get

- "Take a snapshot" with a name, a list of them, "restore" and "delete".
- One is taken by itself before a table is removed for good, and once a day if anything changed. The settings say how many are kept; the oldest automatic one goes first, one made by hand never by itself.
- One is offered before a change to a field that would empty cells, and before an import into a table that exists. Changed on 2026-12-26: it was to be taken by itself before such an import, but importing needs less rights than a snapshot, which holds everything.

## Rules

- **Restoring makes a new base** next to the old one. It never overwrites, so a wrong click costs nothing and both can be compared. Who wants the old one gone removes it as usual.
- A snapshot holds everything, also what rules hide. So taking, restoring and deleting needs `access.manage` on the base and sight of all of it. The new base has the field and record rules of today, and those from then for what was deleted for good since. Only the person who restored it gets a role on it. Everybody else has what the workspace gives them, and no more than in the old base: whoever has less there, also on a table or an interface, gets that lower role in the copy. The same role, because rules can name it; whoever would get around such a rule in the copy gets no access to it. Limits that mean nothing yet move too: those of groups, for whoever joins later, and for somebody without a role on the workspace the copy stays closed until it is opened for them. Otherwise someone could get back a right that was taken away since.
- Automations arrive switched off, links by form and tokens don't come along.
- Accounts are not part of it. A person who is gone by now stays as a name.
- Comments and history don't come along in the first version; the dialog says so.
- Files are kept as long as a snapshot refers to them, so the job that removes unused files has to ask the snapshots.
- A snapshot belongs to its base: when that is deleted for good, so are they. If none can be taken before a table is deleted for good, the table stays up to 7 days longer, then it goes without one.
- Free space is checked before, and the size of each one is shown.

## A duplicate of a base

Added on 2026-12-27. **Duplicate base** is a snapshot that nobody keeps, restored at once: the same parcel, the same rules about who gets what in the new base, the same rights (sight of everything, and `base.manage` in the workspace). Without its records the numbers of the tables begin at 1 again. The move is a `restore`, because that is what it does.

## How

The **parcel** of decision 010 (one description, one file of records per table), packed, in `snapshots/` of the data folder. Restoring is then the import from our own parcel, with new IDs and the comparison at the end. Taking one reads the base in slices from one state of the database, so nobody has to wait.

**Who owns the copy** (both ways, since 2026-12-27): whoever makes it, if they have in the old base all that an Owner has. With a role of their own that has less, such as no export, they get in the copy what they have in the old base, at most what the workspace gives them, and the Owners of the workspace own it. Otherwise copying a base would be a way to take out its data against the wish of its Owners.
