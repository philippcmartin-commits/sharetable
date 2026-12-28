# dashboard

- `Dashboard.tsx` twelve columns, and one on a phone. Loaded when the first dashboard is opened.
- `ItemView.tsx` the frame of a part: title, loading, an error, or why there is nothing. `ItemList.tsx` a list in it.
- `useItemAnswer.ts` the numbers of a part, and again when a record of it changes.
- `pace.ts` how often a number or chart is asked for again while records change.
- `groupFilter.ts` from a group of a chart to conditions for its records. `Behind.tsx` shows these records in place of the dashboard.
- `drawing/` draws numbers and charts.

Each part has a door of its own (`item`), so two lists of the same table can show and allow different things.
