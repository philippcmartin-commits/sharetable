# frame

What runs inside the closed frame, around the code of an extension. `tools/build/frame.ts` makes one script of it, with React, and `../framePage.ts` puts that into the page. Start at `main.tsx`.

| File | Content |
|---|---|
| `sealed.ts` | Takes WebRTC and WebTransport out of the window. Has to be the first import of `main.tsx`: if it fails, nothing after it runs |
| `focus.ts` | Code can only move the focus while the frame has the keyboard. Before any code of the extension, too |
| `main.tsx` | Waits for the port, then draws the extension |
| `port.ts` | What is known from the app, and everything that is said to it, slowly enough that the app doesn't end the frame |
| `modules.ts` | Runs the script that `../translate` made |
| `troubles.ts` | Finds file and line of an error and tells the app |
| `clicks.ts` | Forms and links, which a closed frame doesn't have |
| `text.d.ts` | Style sheets are imported as text |

- Order: seal the window, wait for the port, only then run code.
- The code of the extension runs beside this code and can change all of it. So nothing here protects anything, except `sealed.ts` and `focus.ts`, which are done before. What protects is the page's policy and the app's side of the port (`../host`).
