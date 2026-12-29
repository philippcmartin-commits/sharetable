# moving

What comes from other programs, and whole bases as files (decision 018). All ways end in a parcel in a folder, and `../data/moving` makes the base of it.

| Folder | Job |
|---|---|
| `web` | Asking other servers, without going where nobody may go |
| `reading` | What the readers of other programs share: line breaks in fields of one line, and a report that is full |
| `airtable` | A base of Airtable becomes a parcel |
| `baserow` | A database of a Baserow server becomes a parcel |
| `files` | Files that a person brings for one import, one after the other, and the folder where they lie |
| `csv` | CSV files become one parcel |
| `zoneNote.ts` | What is said about a field that showed everybody the time where they are |
| `zip` | Reading and writing ZIP files, and a base of ours as one |

A new way needs: a function that gets the `Progress`, writes a parcel into a `Room` (`files/place.ts`) and returns its folder; a route that hands it to `moving.unpack`; and `over: () => room.leave()`. Whatever doesn't come along goes into `left`, never away in silence.
