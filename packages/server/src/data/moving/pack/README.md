# pack

A base becomes a parcel. Start at `pack.ts`.

| File | Job |
|---|---|
| `pack.ts` | `packBase`: records, files, then the description |
| `still.ts` | `StillBase`: the base as it was at one moment, through a second connection that only reads. `comparableFields`: results that don't depend on the time |
| `records.ts` | The lines of a table |
| `describe.ts` | Everything but the records |

Secrets, allowed addresses, links of forms, tokens, roles, comments, personal views and the history stay behind. The parcel is checked before it counts: better no snapshot than one that can't be restored.
