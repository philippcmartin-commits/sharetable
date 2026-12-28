# timeline

- `Timeline.tsx` puts everything together: what is loaded, keys, dragging, the list at the side.
- `useTimeAxis.ts` time from left to right, without an end.
- `TimeHead.tsx` months and days above.
- `TimeRows.tsx` the names at the left, and the bars.
- `scales.ts` the scales and the parts of the head. Tested.
- `lanes.ts` which bar goes into which lane of a group. Tested.
- `groups.ts` names and colours of the groups. Tested.

With groups the days on both sides are loaded too. Without them each record has a row, and only those of the visible days have one.
