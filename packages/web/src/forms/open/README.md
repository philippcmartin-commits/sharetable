# forms/open

The page `/f#…` for people without an account. `src/main.tsx` loads it instead of the app, so none of the app comes along (`tools/check-web.ts` looks at its size).

- `OpenPage.tsx` the page: the form, or that it is closed. One sentence for every reason, as on the server.
- `wayByLink.ts` how it talks to the server, and nothing else is asked.

Rules
- The secret is in the address behind "#", in the body of requests, and for files in a header, because their body has no place for it. Never in a title, a text, an error or the storage of the browser.
- Nothing about the product, the base or its people is shown.
