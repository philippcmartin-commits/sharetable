# workspace

The access of a whole workspace. Roles and separate rights are the same parts as on the page of a base (`../People.tsx`, `../Separate.tsx`).

- `WorkspaceAccess.tsx` the page with its four sections.
- `Below.tsx` each base, and what counts there instead. `baseRows.ts` works that out, and says before a role is given which bases it doesn't reach.
- `WorkspaceCheck.tsx` what a person may do in the workspace or one of its bases, and why.

Whoever manages the workspace can be shut out of a base in it. The server then gives no name for it, and the role that shuts them out can still be taken away here.
