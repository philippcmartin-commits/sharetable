# preview

- `Preview.tsx` the extension beside its code, in the same closed frame as everywhere, with the base and tables that the author picks. `Preview.module.css` how it looks.
- `previewUse.ts` which tables and fields: what was chosen before, and a guess for the rest. Only this browser keeps it.
- `usePreview.ts` the draft as the server has translated it. What worked before stays while there is a mistake.

It shows real records, so it only reads until the author switches that on.
