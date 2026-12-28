# access

Names and shapes of the access rules. The logic is in `packages/server/src/access`; the rules in words are in `docs/decisions/002-access-rules.md`.

- `permissions.ts` permissions, built-in roles and their order. Start here.
- `rules.ts` what an admin can store: grants, custom roles, field and record rules.
- `tokenRights.ts` what an API token may do: whole bases, and single tables with rights of their own.
- `actor.ts` who is asking (`Actor`), through which door (`Door`), and the combined result (`TableAccess`).

Rule: no default actor and no "skip checks" flag. The `system` actor is only created in the four places its reasons name.
