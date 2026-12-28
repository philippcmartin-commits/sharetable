# files

Files in the data folder. The database keeps name, type and size; this folder has the content under a random name.

| File | Job |
|---|---|
| `folder.ts` | Saves a stream with a size limit, reads and removes it, lists what is there |
| `copies.ts` | The same file in another cell: `copyFile` in the transaction, `linkEach` after it, `Room` for the limit of the storage |
| `detect.ts` | Type of a file by its content, clean file names |
| `csv.ts` | Lines for a CSV export |
| `storage.ts` | `StorageUse`: one count for attachments, exports and everything on its way |
