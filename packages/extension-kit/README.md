# extension-kit

Everything between the files of an extension and what people see of it (decision 021). For authors: `docs/extensions.md`.

| Part | Used by | Content |
|---|---|---|
| `src/translate` | server | `translate()`: one script and one style sheet from the files, in a thread, without running them |
| `src/framePage.ts` | server | `framePage()`: the page of the closed frame with its headers. The same for all extensions |
| `src/host` | app in the browser | `openFrame()`: makes the frame and holds it to what was chosen |
| `src/frame` | the page of the frame | What runs in there, around the extension |
| `src/api` | extensions | `@sharetable/extension`: hooks and parts |
| `src/typings/extension.d.ts` | the editor | Its types as text for people and AIs |
| `src/builtIn.ts` | `translate`, `frame` | What both agree on about the script |
| `src/ownFiles.ts` | server | Where the files of this package are, from the source and in the program that was built |
| `example` | `docs/extensions.md`, tests | A complete extension |
| `examples` | The app, when somebody begins a new one | Two smaller ones and `client-dashboard`, each in its folder. A file that is new there also has to stand in `packages/web/src/extensions/workshop/files/startFiles.ts` |

`tools/build/frame.ts` puts `src/frame` with React into `dist/frame.js`. Building the app in the browser and starting the tests do that by themselves.

What holds, from the outside in: the attributes of the element and the policy of the page, `connection-allowlist` (Chrome from 152 on), WebRTC taken out of the window, and the checks in `src/host`. The code of the extension runs beside our own in the frame and can change all of it, so nothing in there counts. `tools/browser/flows/extensionFrame.ts` tries to get out, next to a control that does.
