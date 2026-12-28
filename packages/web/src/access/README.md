# access

The access screen of a base: who has which role, separate rights, field rules, record rules and a check with "see the base as this person". The one of a workspace is in `workspace`. The tabs live in React state, not in the address.

- `Access.tsx` the page of a base with its six sections. `Frame.tsx` title and tabs, `useAccess.ts` loading again when somebody else changes something; both also for a workspace. `loadAccess.ts` fetches it all, and knows when the server doesn't tell who has access from the workspace.
- `workspace` the page of a workspace.
- `grantPlace.ts` a base or a workspace as the place where `People.tsx` and `Separate.tsx` give and take.
- `People.tsx` roles, giving, changing and taking one away; on a base those of the workspace show as read only.
- `Separate.tsx` export, API tokens, automations, scripts, publishing forms and sharing interfaces for a base or table; those from the workspace show as read only.
- `FieldRules.tsx` hidden, read only or editable for a field, per role, group, user or everyone.
- `RecordRules.tsx` all, none or a filter of records for a table, with the filter editor.
- `AiInstructions.tsx` what every AI is told about the base.
- `Check.tsx` what a person may do and why, and starting a read-only view as them. `Permissions.tsx` the table with every right and its reasons.
- `sameRule.ts` finds the rule that a new one would replace. `ReplaceRule.tsx` asks before that.
- `PrincipalSelect.tsx` chooses a user, group, role or everyone from `parts/Select.tsx`.
- `principals.ts` names of principals, places and options, and parsing an option back.
- `accessRows.ts` turns the access answer into rows: naming, sorting, labels for field access and record rules.
- `bodies.ts` builds the bodies of grants, field rules, record rules and explain requests from a form.

Rules: nothing decides here who may see something; the server refuses. After a change the parent reloads the lists. Taking away a role, a separate right or a rule and changing a role ask in `Sure.tsx` first. Whatever can take a right away says before who will be signed out then (`losesText` in `admin/signOutText.ts`), because the server ends those sessions at once. An empty list never stands where the server refused: it says what one can't see.
