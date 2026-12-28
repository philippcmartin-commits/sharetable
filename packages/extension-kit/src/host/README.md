# host

The app's side of the port to a closed frame, without React. Start at `openFrame.ts`. **This is where an extension is held to what was chosen**: whatever runs in the frame may be hostile, so nothing it says is believed.

| File | Content |
|---|---|
| `openFrame.ts` | Puts the frame into a page, hands in the code, answers its messages, ends it |
| `given.ts` | What the app has to hand in: the place, the tables and fields that were chosen, and functions that read and write |
| `naming.ts` | From the keys of the frame to IDs and back. Drops every value of a field that wasn't chosen |
| `handed.ts` | Which files the frame was told of. It can ask for these and no others |
| `keyboard.ts` | Takes the keyboard back from a frame while somebody writes in the app, and ends one that goes on |
| `counting.ts` | Ends a frame that says too much |

- Only text comes from the frame, and only through the port. Messages that a frame sends to the window are for nobody: the app must not listen for them.
- A frame that breaks a rule is not warned but ended: our own code in it (`../frame/port.ts`) never does that.
- The rights here are only for the screen. The server checks every request again, with the door of the page (decision 017).
