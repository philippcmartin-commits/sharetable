# changes

The operations behind `packages/shared/src/api/routes/access.ts`, except lists of people, "view as" and explaining inside a base. Start at `index.ts`: `createAccessChanges({ store, now })`.

| File | Job |
|---|---|
| `check.ts` | The checks every operation shares, and the transaction around it |
| `list.ts` | What was given in a workspace or base, what stands below a workspace, and why somebody may do something there |
| `roleGrants.ts` | Roles |
| `separateGrants.ts` | Export, tokens and so on; `users.manage` and `settings.manage` |
| `tell.ts` | Notes for the inbox who got something |
| `rules.ts` | Field and record rules |
| `customRoles.ts` | Custom roles |
| `sharing.ts` | Behind the window "Share" of an interface: who has it, what a plan would open, and giving it (decision 032) |
| `invited.ts` | The role on an interface that an invite brings: whether whoever invited may still give it, and giving it |

Rules
- Everything goes through `inChange`: signed-in person only, one transaction for check and change. It joins a transaction that is already open; an error must then reach whoever opened it.
- Each change returns `affected`, and as `losing` those who can do or see less afterwards. The caller ends the sessions of the latter in the same transaction. Whoever only gains something is told in the inbox and goes on working (decision 002).
- Nobody gives what they don't have (`exceeds`), and nobody takes from others what they don't have. `exceeds` answers the second part only for joining a group; for leaving one and for accounts, taking away is free.
- A path covers the place and everything in it that is not in the trash. Rules are only listed and changed through a base.
- Roles and separate permissions need `access.manage` in the path and in the place itself, or on the workspace above (`needGrants`). Rules need it on the base and on the table (`needManage`).
- `notFound` for what the person can't see, `notAllowed` for what they see and may not change.
- Requests were already checked against their schema. Filters are checked again, because an empty one would open everything.
