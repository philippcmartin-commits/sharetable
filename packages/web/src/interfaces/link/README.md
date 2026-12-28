# interfaces/link

An interface for whoever has the link, at `/v#<secret>/<page>` (decision 031). Start at `LinkPage.tsx`, which `main.tsx` shows instead of the app.

- `LinkPage.tsx` the whole window, and the title of the tab.
- `LinkView.tsx` the name, the pages, and the open one with `../Page.tsx`. The window for sharing shows the same inside, before a link is made.
- `Visit.ts` opens a link, keeps what came for the password as long as the tab, and asks whether it is still open.
- `Closed.tsx` in place of everything else when it isn't.
- `stranger.ts` says to everything inside that whoever looks is nobody.
- `place.ts` the page in the address. What is open on it is kept in the history of the tab, so that no value from a table gets into an address.

Rules

- **The pages are those of the app.** They get a handle in place of the ID of the base (`../../api/linkDoor.ts`), and `call.ts` asks the routes for strangers. What has no such route fails there, before anything is sent.
- `isByLink(base.id)` is for what would be offered and then refused: people to choose from, the history of a record, copying the address. It protects nothing, the server does.
- Nothing here asks who is signed in, and there is no live connection. `LinkView.tsx` asks every minute, and at once when somebody comes back to the tab.
