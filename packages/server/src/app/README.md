# app

Starts and stops the server. The only folder that knows all others.

| File | Job |
|---|---|
| `main.ts` | The program: reads what was typed, starts the server, or hands over to a command |
| `commands.ts` | The other commands, for someone who sits at the server |
| `program.ts` | Which version this is, and where its other parts lie: in the source or in the folder that `tools/build/program.ts` made |
| `parent.ts` | What the server says to the program that keeps it running (`packages/setup`), and how that one stops it |
| `copies.ts` | The last backups and snapshots, for the app of this computer. Told only when something is different |
| `restore.ts` | What `restore` asks and says. The work is in `../backup/restoring` |
| `screen.ts` | Asking in the terminal, also without showing what is typed |
| `start.ts` | Data folder, port, timers; `stop` ends them in order |
| `secondServer.ts` | The same server once more, over HTTPS, for other devices (`src/network`) |
| `awake.ts` | Keeps the computer from going to sleep, if somebody switched that on |
| `wire.ts` | Puts all parts together, without a port or timer |
| `updateParts.ts` | Which version this is, for "What's new" and for looking for newer ones |
| `telling.ts` | Open screens hear of changed accounts, sessions and groups |
| `dataFolder.ts` | Lock, key, database, and whether the two belong together |
| `key` | The key file, protected by Windows, or a file somewhere else |
| `checkParcel.ts` | Tries a parcel out in a new, empty server, for `tools/check-parcel.ts` |
| `jobs.ts` | What runs every hour (emails have a round of their own in `start.ts`), and every five minutes for NOW() and TODAY() |
| `repeat.ts` | Rounds that never overlap |
| `logFile.ts` | `logs/server.log` |

Start: `node packages/server/src/app/main.ts start --data <folder>`. It listens on this computer only.

- One process per data folder, because tables are kept in memory. The lock ends with the process, also after a crash.
- Something new with a table, a timer or a setting is wired in `wire.ts` and cleaned up in `jobs.ts`.
- After an error that nobody caught, the stack goes to the log and to stderr, both written at once, and the process ends (`crashed`).
- The log never has a request body, a cell value or a secret.
