# 011 The app in the browser

Written before the first line of the app. What turns out differently is changed here.

## Big tables

The grid has to be smooth with 50,000 records, with a real scrollbar, groups and sums. Pages with "next" can't do that: whoever drags the scrollbar to the middle would load everything before it.

**Decision: open a list, then ask for windows of it.** The server already keeps the order of a query in memory (`data/query/cursors.ts`).

| Request | Answer |
|---|---|
| Open: view or own filter, sort, group, search | the list's secret, number of records, groups with start and count, summaries, and the first window |
| Window: list, start, how many | exactly that many places. A record that is gone or out of sight by now is an empty place, so nothing jumps |

- The same rights, budget and page limits as `queryRecords` apply, and each record is checked again when it is sent. Summaries and groups only use fields the person can read.
- The browser loads what is on screen and one screen in each direction, and drops windows far away. While someone drags, it waits until the bar rests for a moment.
- **Changes by others** arrive live and are put in place. If a changed field takes part in filter, sort, group or search, the list is out of date: the browser opens it again, at most every 2 seconds, and never while a cell is being edited. Then also an answer that is on its way is dropped. A record someone just edited stays where it is until they leave it, with a hint that it will move.
- The list is forgotten after 15 minutes without use or a restart. The browser then opens it again at the same record.

## Writing

- One saved cell is one request, sent with the revision it was based on (`ifRevision`). On a conflict the app shows both values and asks.
- The new value is on screen at once, marked until the server has answered. A refused one goes back and says why. Text that somebody wrote is never thrown away: it is kept, marked as not saved, with "try again".
- Paste, fill and delete of more than 50 records go in batches one after the other. If one is refused, the app stops, says how far it got, and undo takes back what was done.
- **Undo** is a list of opposite changes, one for each table, kept while the tab lives for the last 10 tables that were open. Not one across tables: undoing something one doesn't see confuses. It only undoes own changes. Cells that someone else has changed since stay as they are, everything else of the same change is taken back, and a message says how much.
- If the server can't be reached halfway, what is not undone yet stays in the list, so it can be tried again. When there were too many requests, the app waits as long as the server asks for.
- A value that couldn't be saved because the server can't be reached is kept, marked as not saved, with "try again", also when the person goes to another table. The same for conflicts: they are asked about one after the other.
- If a newer list can't be fetched, the old one stays and a line above it says so.

## When a session ends

- After a sign-out nothing is kept: the page is loaded afresh, in every tab of the browser. The sign-in page only appears after the server has confirmed it, otherwise the app says that the person is still signed in.
- A session can also end by itself: fewer rights, too old, signed out elsewhere. If nothing is unsaved, the page is loaded afresh as after a sign-out, and the sign-in says that the session has ended. If something is, it stays in memory, but hidden, also for screen readers, and the live connection is closed. The sign-in over it names the person. If they sign in, everything is loaded again with the rights of now, and what wasn't saved is still there. If it is somebody else, everything old is dropped before anything new is shown.

## Building blocks

- React and Vite. No library for state, routes, tables, dates or components: each would be a large part of the 250 kB and most of the grid is special anyway.
- One store per open table outside React. A cell only draws again if its own value changes.
- The first screen has sign-in, sidebar and grid. Everything else loads when it is opened.
- Styles are CSS modules over one file of colours, sizes and spacing, light and dark. No styles in the page, so the strict `Content-Security-Policy` stays.
- Own look and own icons. Nothing is taken from Airtable's design.
- Everything works with the keyboard, has a visible focus and enough contrast (WCAG 2.2 AA). The grid tells screen readers rows and columns.
- The server gives out the built files itself, from a list read at the start. A path that is not on the list doesn't exist.

## Tests

Logic (store, selection, paste, undo) with Vitest. Real flows with Playwright in the installed Chrome or Edge, against a real server with invented data: sign in, create a base, edit, paste 200 rows, undo, two people at once, 50,000 records without a frame over 50 ms while scrolling.
