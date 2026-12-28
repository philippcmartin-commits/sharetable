# extension

What the browser test `../flows/extensionFrame.ts` needs. It runs the frame of `packages/extension-kit` without the rest of the app, with servers of its own on this computer only.

| File | Content |
|---|---|
| `hostile.jsx.txt` | An extension that tries every way out that we know. As text, because it is handed to the translator and is no part of our program |
| `files.jsx.txt` | An extension that asks for files it was not given, for `../flows/clientDashboard.ts` |
| `outside.ts` | Everything an extension could reach: a server for its messages, one for WebRTC, and Chrome's own record of the network, which also shows names that were only looked up |
| `stand.ts` | The page of the app with its policy, the page of the frame, and weaker ones for the control |
| `page.ts` | Runs in the page of the app: opens frames and notes what they cause |
