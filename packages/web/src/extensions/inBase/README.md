# inBase

Extensions beside the tables of a base, for everybody who can open it.

- `PlacesList.tsx` the list in the sidebar. `placeActions.ts` its menu, and everything that changes a place.
- `PlaceScreen.tsx` one that is open. **The server can't tell its requests from those of the app**, so only `../frame` holds it to what was chosen for its place.
- `PlaceDialogs.tsx` adding one and its settings, loaded when somebody asks for them.
