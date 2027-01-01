# records

Lists of records on a page.

- `pageRecords.ts` what a page shows, as a base with one table and one view, and which fields stand beside each other in an open record. The start for everything here.
- `ListPage.tsx` a page of type list: filters, search, the records, and the window of one of them.
- `PageBoard.tsx` the records in the layout of the page, or as cards where a grid has no room. Dashboards use it as well.
- `PageGrid.tsx` the grid. Width and order of columns can be changed, for this visit.
- `OwnFilters.tsx` the filters that the page offers to its readers.
