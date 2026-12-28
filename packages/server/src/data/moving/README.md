# moving

Whole bases: packing one into a parcel, making a new one of a parcel, snapshots (decisions 012 and 018). Start at `moving.ts`. The parcel itself is described in `packages/shared/src/moving`.

| File | Job |
|---|---|
| `moving.ts` | `Moving`, one for the whole server: `unpack` for every import, `snapshot`, `restore`, `duplicate` for a whole base, `duplicateTable`, `duplicateField`, the report, and `recover` for the start of the server |
| `moves.ts` | The queue: one at a time in a workspace, two in all, stopping, and how each ended |
| `rows.ts` | The table `moves` |
| `progress.ts` | How far one is, and the word to stop, also as a signal for work that waits |
| `pace.ts` | How much to do before everybody else gets their turn |
| `parcel` | Reading and writing a parcel in a folder, new IDs, what stays behind |
| `pack` | A base of ours becomes a parcel |
| `unpack` | A parcel becomes a new base |
| `duplicate` | A copy of a table or a field inside its base. It needs no parcel |
| `snapshots` | Parcels in sealed files, those taken by themselves, and who may use them |

## Moving something in

`moving.unpack({ from, workspaceId, userId, name, people, need, over })` answers at once with the ID of the move. `from` is a folder with a parcel, or a function that writes one and returns the folder; it gets the `Progress` and has to ask `progress.check()` now and then, so that "Stop" works. A `MoveEnded` that it throws says what the person is told. `need` throws if the person may not make a base there (any more). `over` runs however it ends, for example to remove the folder. A function starts anew only when somebody starts it anew: after a crash nothing goes on by itself.

## Writing something out

`moving.pack({ baseId, userId, need, write, failed })` packs a base into a folder and gives it to `write`, in the same queue. `../../moving/zip/outgoing.ts` makes the ZIP file of it.

## Rules

- **Until the last transaction the base has `arriving = 1` and a trash mark.** `Memory` gives nothing for it, so no list, route, search, job or automation finds it. Only the store that builds it sees it.
- **Whatever goes wrong, nothing stays.** `unpackParcel` removes rows and files itself. After a crash `recover` does, before the first request. Pieces are saved without waiting for the disk (`inPassingTransaction`), because after a power cut they are taken away anyway.
- **A parcel comes from outside, also our own.** Each part goes through the code of a request. What doesn't fit goes into the report and never stops the rest.
- Nothing here is longer than one piece. Two exceptions: `parcel.json` is read in one go (at most 32 MB), and SQLite now and then writes its log back into the file.
- Records are read from the source three times: cells, links, comparison. So a source must give the same each time.

Speed: `packages/server/test/moving/measure.ts`.
