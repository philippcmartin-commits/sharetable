# web

The app in the browser: React, built with Vite. Why it is built like this: `docs/decisions/011-app-in-the-browser.md`.

`public` has what needs a fixed address: icons and the name of the app for home screens.

| Folder in `src` | What is in it |
|---|---|
| `shell` | The frame: which screen is shown, sidebar, workspaces |
| `account` | Signing in, invites, passwords, the own account |
| `state` | What the whole app knows: place, session, open base, live connection |
| `api` | The only way to the server |
| `structure` | Changing tables, fields, views and the base |
| `dependencies` | What uses a field, and what it uses |
| `automations` | Building automations |
| `drafts` | Saving, undoing and joining what is changed in a draft |
| `forms` | Building forms, filling them in, their links |
| `clicks` | The buttons of records |
| `interfaces` | Reading and using interfaces: pages, dashboards, records behind a page |
| `syncs` | Tables that are kept up to date from another base |
| `moving` | Snapshots, how far work on whole bases is, what came along, a base as a ZIP file |
| `movingIn` | Making a base of one from Airtable, Baserow, CSV files or a ZIP file |
| `help` | The page at `/help`: short texts about every part of the app |
| `whatsNew` | What each version brought, and the dot after an update |
| `overview` | How much is in which base, and what happens there |
| `parts` | Buttons, menus, dialogs: look here before you build one |
| `look` | Colours, sizes, spacing |

`src/main.tsx` starts it. `node node_modules/vite/bin/vite.js build packages/web` builds it into `packages/web/dist`, and the server sends it from there.
`node tools/browser/demo.ts` starts a server with invented data and prints how to sign in.

Rules
- The first screen loads at most 250 kB compressed (`tools/check-web.ts`). What few people open is loaded when they open it: `lazy(() => import(…))`.
- No packages besides React. Types from `@sharetable/shared` come with `import type`; values only from files there without schemas.
- Nothing decides here who may see something. The app hides buttons that would fail, and the server refuses.
- Everything works with the keyboard and has a name for screen readers. Colours come from `look/tokens.css`.
- Texts are short and say what happens. A button says what it does, an error what to do next.
