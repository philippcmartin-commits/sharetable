# steps

The automation from top to bottom.

- `Flow.tsx` all levels, groups and their cases below each other. `StepCard.tsx` one card, with its keys.
- `AddStep.tsx` the plus between two steps, which also takes a dragged one. `dragging.ts` which one that is.
- `useStepMenu.ts` copy, move, delete. `MoveDialog.tsx` moving without a mouse to any place. `copied.ts` the copied step, also for another automation.
- `stepWords.ts` name, help and picture of each kind, and which are offered. `stepSummary.ts` the line below the name. `placeNames.ts` a place in words.
