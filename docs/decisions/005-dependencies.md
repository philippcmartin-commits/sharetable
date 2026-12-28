# 005 Dependencies

**Node already has** SQLite with online backup, Argon2id, WebSocket for clients, AES-GCM, and TypeScript without a build step for the server. We use those instead of packages.

**Node version.** Node 26 or later. The installer brings its own copy; build releases with the newest 26.x, because older ones have known holes.

| Package | Licence | For |
|---|---|---|
| zod | MIT | one definition for types and validation |
| typescript, vitest, oxc-parser | Apache-2.0, MIT, MIT | checks, not shipped; oxc-parser reads imports for the border check |
| fastify with cookie, static, multipart, websocket | MIT | HTTP |
| re2js | MIT | `REGEX_` functions in formulas. JavaScript's own patterns can run for minutes on a short text and would block everyone; this one always finishes in time proportional to the text |
| react, react-dom | MIT | drawing the screens. Chosen over smaller ones because every AI and most people know it (decision 011) |
| vite, @vitejs/plugin-react | MIT | building the app in the browser; not shipped |
| playwright-core | Apache-2.0 | tests in the Chrome or Edge that is installed anyway; it downloads no browser; not shipped |
| @codemirror/* (eight parts of CodeMirror 6) | MIT | the window for writing scripts, loaded only when somebody opens it. Works with the keyboard, on phones and with screen readers, and its syntax tree is what completion is built on |
| temporal-polyfill | MIT, with a part under Apache-2.0 | dates and time zones in browsers without `Temporal`, such as Safari before 27.3; only those load it |
| sucrase | MIT | turns the TypeScript and JSX of extensions into JavaScript; plain JavaScript itself, so no file for each system |
| tailwindcss | MIT | the styles of extensions, from the classes in their code |
| isolated-vm | ISC | scripts; native, 21 MB unpacked |

**Left out: lightningcss** (MPL-2.0). Vite brings it for minifying CSS. `pnpm-workspace.yaml` removes it; builds work without it when CSS minifying is off or done by another tool.

**Checks.** `tools/check-licences.ts` for licences, `pnpm audit` for known holes, exact versions in the lock file. pnpm runs no install scripts of packages unless we allow them by name.
