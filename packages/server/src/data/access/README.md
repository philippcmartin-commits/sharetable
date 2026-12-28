# access

The SQL behind the access rules. Start at `store.ts`. It returns what is stored and decides nothing; that happens in `src/access`.

| File | Job |
|---|---|
| `store.ts` | `createAccessStore(db)`: all queries and changes together, and `transaction` |
| `rows.ts` | The types they return |
| `people.ts` | Status of a user, groups, members, tokens |
| `places.ts` | Which base and workspace something is in and whether it is in the trash; fields and pages |
| `grants.ts` | Roles, separate permissions, custom roles |
| `rules.ts` | Field and record rules |
| `viewLinks.ts` | What of a link to an interface counts for rights: its interface and pages, and whether it can be open |
| `news.ts` | Who was told of a role or permission they got, and what they have read |
| `secrets.ts` | Which secrets of scripts somebody would get by joining a group |
| `statements.ts` | Runs constant SQL with bound values |

Rules
- Every call reads the current state. Whoever wants to keep something for a request does that above.
- Grants and rules are returned even if their table is in the trash. `Place.inTrash` tells, also when only the base or workspace above is there.
- Page configurations and record rules come back unchecked. `src/access` checks them and closes what it can't read.
- Grants have no foreign key to their table, base or workspace. Whoever deletes one of those for good deletes its grants too.
