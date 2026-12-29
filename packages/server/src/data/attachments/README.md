# attachments

Files in cells: taking in, handing out, cleaning up. The content is in `../files`, the row in `attachments`, and the cell has the ID.

| File | Job |
|---|---|
| `upload.ts` | `uploadAttachment` into a cell, `uploadWaiting` for a record that doesn't exist yet |
| `waiting.ts` | Gives a waiting file to the record that is being created |
| `slots.ts` | `UploadSlots`: how much may come in at the same time |
| `read.ts` | `readAttachment`: opens a file through its record and field |
| `cleanUp.ts` | `removeUnusedFiles`, the hourly job, also for the pictures of `../looks` |

## Rules

- Rights are checked before the first byte and again in the transaction that saves, with a new gate.
- A file belongs to one record and one field for good. It is handed out only while the cell names it.
- Order: file first, then the row together with the cell. So a row always has its file; a file without a row is removed later.
- A file that waits for a record that never comes is removed after a day.
- Why files stay a while, and why images can be shown: decision 007.
