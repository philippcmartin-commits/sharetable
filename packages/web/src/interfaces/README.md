# interfaces

The pages of interfaces, for the people who use them. Many of them can open nothing else.

A page is only another way to records. `records/pageRecords.ts` describes what a page shows as a base with one table and one view, and gives this base an ID that is a door (`../api/door.ts`).
So grid, boards, record window, comments, files and undo are those of the app, and whatever they ask the server for goes through the page. What a page doesn't allow is missing in the
rights of that table, and what somebody forgets asks for a base that doesn't exist.

- `InterfaceScreen.tsx` finds interface and page of the address, and says it when a page was changed or taken back meanwhile. `usePage.ts` loads a page and follows it, `keptPage.ts` decides
  what stays on the screen.
- `Page.tsx` a page of any type. It doesn't know the address: it gets a `PageWay` (`way.ts`) with what is open and where to go. **Whoever builds pages shows them with it**, see below.
- `PageNews.tsx` the words for a page that has changed or is gone while somebody writes, also in the window of a record that has a page of its own.
- `PageHead.tsx` name, description and the controls of a page. `Pages.module.css` what the pages have in common.
- `records/` lists. `detail/` one record, beside a list or as a page of its own. `dashboard/` numbers, charts and lists beside each other.
- `Overview.tsx` text and tiles, `PageLink.tsx` a link to another page, `pageIcons.ts` a picture for each type.
- `build/` building pages, loaded only for those who may. `ForBuilders.tsx` the way there from a page. `askPage.ts` which dialog about interfaces is open.
- `InterfaceTiles.tsx` interfaces to choose from. `InterfaceMark.tsx` the logo or picture of one, `iconNames.ts` what the pictures are called.
- `PageTabs.tsx` the pages of an interface on top or at the side, in the app and by link.
- `OutsideHead.tsx` picture and name above the page, for people from outside when the sidebar is closed.
- `link/` an interface for whoever has the link, without the app around it. `share/` the window "Share": people first, then these links.
- `ownFilter.ts` what a reader has narrowed a page down to, as it stands in the address. `filterWords.ts` a condition in a few words.

For the builder

```tsx
<Page page={{ ...draft, config: edited }} way={way} isDraft picking={{ picked, onPick }} />
```

- `page` is a `PageDraft` of the server with whatever is edited in its `config`. Records come through the draft that the server has, so save first; the new `revision` makes the lists and charts ask again.
- `way` keeps `spot` in a state instead of the address, so that nobody leaves the builder with a click.
- `picking` (dashboards): a click chooses a part and does nothing else. It says the place of the part in `items`. `tools` are drawn on each part, and `grid` is the element around them.
- `isDraft` sends no form and starts no button.

Rules

- **Nothing here names a table, a view or a base** to somebody who only has the interface. The server sends no name of the base or workspace to them; what stands above the pages is the picture and the name of the interface.
- **Not found and not allowed read the same.**
- **What somebody writes doesn't go away by itself**: `isWriting` in `../state/leaving.ts` decides that.
- Text of whoever built the page is Markdown, shown with `RichText`.
