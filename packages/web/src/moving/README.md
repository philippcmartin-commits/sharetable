# moving

Snapshots of a base, how far work on whole bases is, and what came along when it was over (decisions 012 and 018).

- `moves.ts` everything that is a `MoveState`: `follow(move)` with the answer of the route that started it, and from then on it is asked how far it is, on every screen and after the page was loaded again. How it ended is told in a message, unless it is on the screen anyway.
- `MoveProgress.tsx` shows one of them by its ID: phase, count, "Stop", and how it ended with a way on or what helps. `WorkspaceMoves` shows all of this person in a workspace. An import needs nothing more than `follow(answer)` and `<MoveProgress id={answer.id} />`.
- `moveTexts.ts` the words for phases, ends and reasons. `remembered.ts` which ones this browser knows, for each person, only IDs.
- `BaseAsFile.tsx` asks what goes into a ZIP file of the open base, says who can read it, and shows how far it is.
- `WholeBase.tsx` the frame of a screen that shows everything in a base, and what somebody reads who can't see everything.
- `snapshots/` taking, listing, restoring and deleting them.
- `arrival/` the report of what came along.

Rules
- Nobody is asked while the window is hidden, and the pauses grow with the time (`pauseAfter` in `moves.ts`).
- Whether somebody may do all this is in the description of the base: `whole`, and `arrived` if there is a report. `mayUseSnapshots` in `structure/rights.ts` reads it, so no request is sent that would be refused.
- What has worked is put away once it was seen. What failed stays until somebody closes it, and so does a ZIP file, because it still has to be fetched.
