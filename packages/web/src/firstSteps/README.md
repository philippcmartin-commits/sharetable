# firstSteps

The page `/first-steps?for=me|others|always`: leads whoever has just made a new ShareTable through the first settings. It comes after the first account (`../account/NewAccount.tsx`), and later from "Users and settings". The installer opens it too.

- `FirstSteps.tsx` the question what this computer is, the list of steps, and the step in the address. "Leave out" only goes on, nothing is stored.
- `steps.ts` which steps there are for which computer, and whether each is open, begun or done, only by what the server answers.
- `OthersStep.tsx` opens the network with one click and gives the link. `AwakeStep.tsx`, `BackupsStep.tsx`, `WorkspaceStep.tsx` the others.
- `End.tsx` what is still missing, and what that means.
- `texts.ts` titles and words for the states.

The parts for network, backups and staying awake are those of `../admin`, with the same routes, rights and questions for the password. Never say here that something works that nobody has tried: a folder is no backup, and an open door is no proof that another computer gets through.
