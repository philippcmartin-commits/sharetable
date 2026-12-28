# backups

What backups need from the database. How copies are made, checked and restored is in `packages/server/src/backup`.

| File | Job |
|---|---|
| `snapshot.ts` | One state of a database in use as a file, its check, and which files it names. Used by the thread that makes copies |
| `settings.ts` | Folders, time, number, keys of the passwords, and how the last rounds went |
| `copies.ts` | The last backups and snapshots in short, for the app of this computer (`../../app/copies.ts`) |
| `hold.ts` | Only one server at a time writes into a folder |
| `installation.ts` | The name of this installation, and the pause after restoring |
| `restored.ts` | `settleRestored`: ends access and work in the database of a copy before it is started |
| `warnings.ts` | What admins are warned of in the inbox and by mail |

Everything encrypted with the key of the installation has to be in `forgetSealed` (`restored.ts`) and in `sealedWithKey` (`settings.ts`). A new kind of secret, link, token or waiting work belongs into `endAccess` or `endWork`.
