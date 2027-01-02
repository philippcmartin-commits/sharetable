# window

A window made of pages, served to a browser on this computer (decision 030). It knows nothing about Toastable; the pages come from `../guide`.

| File | Job |
|---|---|
| `server.ts` | The little server: who gets an answer, and when it ends |
| `browser.ts` | Opens these pages in a window of Edge or Chrome without an address bar, and Toastable itself in a tab of the usual or a chosen browser |
| `windowIcon.ts` | On Windows: starts what gives that window a sharp icon in the bar at the bottom of the screen |
| `installed.ts` | The browsers we know, and which of them are on this computer |
| `html.ts` | Makes pages. What isn't made by `h` is text and stays one |
| `script.ts`, `style.ts` | What runs in a page, and how it looks |

- **Only `127.0.0.1`, only its own `Host` and `Origin`, only with the secret.** Everything else gets the same "not found".
- **The address that a browser is started with works once.** Other programs can read it in the list of what runs, so it is exchanged at once for a second secret. On Linux and Mac another account of the same computer could be quicker than the browser; then the person sees "not found" instead of the window.
- **An address with a secret never stands in the arguments of a program.** `wayTo` gives one that says nothing and leads on once. While a browser that was started hasn't come, the server stays up to three minutes, also without a window.
- Each page keeps a connection open. A few seconds after the last one is gone the server ends, unless something is being done.
- Forms and links do the work, so all of it can be used with the keyboard and a screen reader. The script only shows what is going on, and copies.
