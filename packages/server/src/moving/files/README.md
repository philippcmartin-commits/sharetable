# files

An import from files: a person brings them one after the other, looks, changes, and starts. Start at `drafts.ts`.

| File | Job |
|---|---|
| `drafts.ts` | `Drafts`: imports that wait to be started. Five for each person, thirty in all, for 24 hours, in memory |
| `received.ts` | Saves one file, and tells CSV from ZIP by its content. What is neither is refused with what to do instead |
| `parcelView.ts` | What a ZIP file with a parcel holds, for the person |
| `start.ts` | The files become a parcel, and the parcel a base |
| `place.ts` | `WorkPlace` and its `Room`s: folders for whatever is on its way in or out |

- Everything in a `Room` counts as used storage until `leave`. The folder `moving` in the data folder is in no backup, and the start of the server empties it.
- One thing after the other for each import (`turn`), so a file can't be removed while it is read.
- An import belongs to the person who began it. For everybody else it doesn't exist.
