# build

Building the pages of interfaces. Everything here is loaded only for somebody who may build: `../InterfaceScreen.tsx` loads `BuildScreen.tsx`, the sidebar `pages/PageTree.tsx`, and
`../../shell/Asked.tsx` the dialogs. A browser test sees to it.

- `BuildScreen.tsx` loads the draft and the tables behind it. `Builder.tsx` holds what is open: the page, the chosen item, the open settings. It follows what others change.
- `building.ts` what everything inside knows (`useBuilding`), and `usePart`: the settings of the page or of the chosen item, whichever is open.
- `Stage.tsx` the page in the middle, drawn by `../Page.tsx` as for readers, or the questions of a form by `../../forms/build`.
- `draft/` the open draft, what a change needs besides, and where something is wrong.
- `settings/` everything at the side. `dashboard/` adding, dragging, moving and resizing items.
- `record/` the fields of an open record: moving them, choosing one, adding and taking off.
- `head/` the line above the page: how it stands, undo, publishing, and what is missing.
- `new/` the question for a new page and the suggestion that is made of the answer.
- `publish/` what readers get and what changes for them, in sentences.
- `pages/` the pages in the sidebar, their menus and dialogs. `share/` looking at an interface as somebody. The window "Share" is in `../share`.

Rules

- **Change a page only with `open.edit(...)`.** It adds to the list of fields whatever is used, and saves at once.
- **A place on a dashboard means something only together with the items that were there** (`ItemAt`). Before anything is changed by it, `draft/again.ts` finds the item in the draft as it is now. If it isn't certain, nothing is done.
- **Nothing can be changed by readers until whoever builds allows it.** A suggestion never allows it by itself.
- **What is used and not shown is said**, beside the field and before publishing, because it can be found out from the order or the colours.
- A deleted field in conditions is never taken out by itself: there would be more records than before.
- What is open is not in the address, only that a page is being built (`?build=1`). A page that isn't published always opens here.
- The page shows real records, and changing one there changes it. Only forms and buttons do nothing.
