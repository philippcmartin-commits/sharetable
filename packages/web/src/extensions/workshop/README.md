# workshop

The page "Extensions" of a workspace.

- `Extensions.tsx` decides what a person sees: `Written.tsx` (all extensions, for people with `extension.edit`), one of them in the editor, or `ToAdd.tsx` (what others can add, without the code). `Workshop.module.css` how the lists look.
- `editor` files and code. It is loaded only when somebody opens one. `preview` the extension beside its code.
- `dialogs` a new one, publishing, versions, and both ways to an AI. `files` everything about files that needs no screen.

Rules
- What stands in the draft runs only in the preview of somebody who may write it. Everybody else gets published versions.
- An answer of an AI or a file of somebody else comes as a draft. Nothing is published by itself.
