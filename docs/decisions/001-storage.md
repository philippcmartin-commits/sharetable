# 001 Storage

**Decision.** One row per record in `records`, with cells as JSON keyed by field ID. Links have their own table. Tables in use are kept in memory and updated with each commit. Filter, sort, group and search run in our code on that copy.

**Why**
- The same function decides views, access rules, "find records" and "record matches conditions". With SQL for some of them, small differences would become security holes or missed automations.
- No value and no field name from a user ever reaches an SQL string.
- Adding or changing a field needs no change to SQL tables.

**Measured** on a usual PC with Windows with 50,000 records of 30 fields, Node 26.7:

| | Built-in `node:sqlite` | `better-sqlite3` 13.2 |
|---|---|---|
| Load the table into memory | 1.0 s | 0.5 s |
| Filter with 3 conditions | 10 ms | 26 ms |
| Sort 50,000 by two fields | 170 ms | 151 ms |
| One edit with commit and event | 1.1 ms | 1.0 ms |

One run each, so small differences mean nothing. Both are fast enough, so we use the built-in one and need no native package.

**Consequences**
- A link is stored once, under the field with side "from". Moving either of the two fields to the trash hides both; restoring one brings both back. Emptying the trash removes both and the links.
- Long work (loading, big sorts, import) is split so that others are not blocked. The load test in `tools/load` checks this.
- Tables nobody uses are dropped from memory. The limit is a setting.
- `synchronous = FULL`: a saved change survives a power cut.
