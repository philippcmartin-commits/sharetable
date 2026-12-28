# editor

- `Editor.tsx` loads an extension. `Desk.tsx` files, code and preview beside each other, on a small screen as tabs. `Desk.module.css` how that looks.
- `DeskHead.tsx` how it stands, and what can be done with all of it. `FileList.tsx` the files. `Said.tsx` the console.
- `OpenExtension.ts` the draft: saves by itself, undo, what happens when two people write (`drafts`).
- `CodeFile.tsx` one file in the editor of `automations/script/editor`. `language.ts` colours and completion, `offers.ts` what is offered: the names of the kit, and the keys that `extension.json` has.

Whether the code is right is only said by the server, which translates it (`preview/usePreview.ts`). The editor has no second opinion.
