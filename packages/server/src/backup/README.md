# backup

Copies of the whole installation while people work, and bringing one back (decision 018). What it needs from the database is in `../data/backups`, the format of the list and the key in `packages/shared/src/moving/backupFormat.ts`.

| File | Job |
|---|---|
| `service.ts` | `Backups`: the round of every minute, the settings, one now, who gets warned, the pause after restoring |
| `due.ts` | When a folder gets its next copy |
| `warnings.ts` | What is wrong enough to tell somebody |
| `browse.ts` | The disks and the names of folders, for whoever chooses one in the browser, and a new folder |
| `places.ts` | Which folders may be chosen, and whether one is there |
| `run.ts` | Starts a round in a thread of its own and stops it |
| `thread.ts` | The thread. A built program needs it as a file of its own |
| `round.ts` | One round: the state of the database, its check, the files that belong to it, then folder after folder |
| `copy.ts` | One copy into one folder |
| `care.ts` | Older copies: read again, mended, removed |
| `shelf.ts` | What lies where in a folder, and changing names |
| `names.ts` | All names in there |
| `list.ts` | The list of a copy, closed with the key of its password |
| `keyFile.ts` | The key of the installation, closed with the password |
| `box.ts` | Encrypting a file in pieces |
| `pieces.ts` | Reading and writing files piece by piece, with their hash |
| `trouble.ts` | From an error to the reason that people see |
| `restoring/source.ts` | Which copies are in a folder, opening one, checking all of it |
| `restoring/restore.ts` | Writing it into an empty data folder |

A folder that somebody chose

```
toastable-<installation>/
  READ ME.txt
  lock
  copies/<time>-<random>/   list, database, key (only with a password)
  files/<2>/<hash of the place>-<random>[.box]   each once, for all copies
```

Rules
- A copy counts once its folder has its own name. That comes last, after everything was read back and compared. `.part` is being written, `.gone` is being removed, `.damaged` was found to have changed.
- Nothing is touched whose name isn't exactly one of ours, and links are never followed.
- The password is stored nowhere. The database has the key for the lists, closed with the key of the installation, and the finished key file that goes into each copy.
- Every file has a key of its own, which is in the encrypted list. So a file stays when the password changes. The list also says with which password it was made: that key stays in the database as long as a file needs it, because only with it one that has gone bad can be made again to the last byte.
- Everything here that reads or writes files waits for the disk, so it runs only in the thread or in the command `restore`. `service.ts` and `places.ts` run in the server and never wait.
- Whatever removes files from the data folder does it through `Backups.cleaning`.
