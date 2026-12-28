# extensions

What app, server and frame of an extension agree on (decision 021). The programs that work with it are in `packages/extension-kit`.

| File | Content |
|---|---|
| `fileLimits.ts` | Which files an extension can have, how many and how large. Without zod, so the browser can load it |
| `files.ts` | Schema of the files |
| `manifest.ts` | Schema of `extension.json`: which tables, fields and settings the author needs |
| `settings.ts` | What somebody has set for a place, together with the defaults |
| `messages.ts` | Every message between app and frame, and their limits |
| `pictures.ts` | The preview of a file as the frame gets it, and what is not let in |
| `readMessage.ts` | Checks what a frame says. The frame may be hostile |

Rules: a frame names keys of `extension.json`, never IDs of tables or fields. Everything it says is text, so its size is known before anything is read. `messages.ts`, `pictures.ts`, `readMessage.ts`, `settings.ts` and `fileLimits.ts` import no value from a file with schemas.
