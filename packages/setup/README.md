# setup

Installs Toastable, keeps it running, updates it and takes it away again, with commands or in a window. `tools/build/program.ts` makes one file of it, `manage.js`, that lies beside `server.js` in every version. How it is meant: decisions 018 and 030.

| File | Job |
|---|---|
| `src/main.ts` | The commands |
| `src/install.ts` | `install`, `update`, `stop`, `remove`, and whether there is a Toastable in another folder |
| `src/repair.ts` | `repair`: puts back everything that an installation makes, without touching the tables |
| `src/found.ts` | What is left of an installation: which version, whether it can run, whether somebody has to say where the tables are |
| `src/programFiles.ts` | Compares the files of a version, and exchanges them by renaming |
| `src/tables.ts` | Looks at the tables without changing a byte: missing, empty, damaged or ours; what is a copy of our own; when the server may not be started |
| `src/folders.ts` | Which folders are refused, and new ones that are closed to other accounts |
| `src/refusal.ts` | Why something wasn't done, and what went wrong without stopping the rest |
| `src/serverCommand.ts` | Restarting, and commands of the server that need the data for themselves, such as a new password |
| `src/run.ts` | Keeps the server running: starts it again after a crash, with longer and longer pauses |
| `src/arriving` | A version that Toastable has downloaded by itself: checked, unpacked, put in place |
| `src/trial.ts` | An update is a trial until the new version ran for ten seconds; otherwise the old one comes back |
| `src/restore.ts` | A backup in place of the data: restored beside it, then the two folders change places |
| `src/dataCopy.ts` | The copy of the database before an update or an installation over tables that are there, and putting it back |
| `src/place.ts` | The folder of the program, and the small files in it |
| `src/systems` | What differs: a task on Windows, systemd on Linux, launchd on a Mac; the firewall, certificates, the menu and the desktop |
| `src/guide` | The questions of the setup, and the pages of the app |
| `src/window` | The little server for these pages, and the window |
| `src/join` | What stands behind a link to join, and whether its certificate may be trusted |
| `src/server` | A rented server with Linux, prepared by one command |
| `src/tunnel` | An address on the internet, through a tunnel of Cloudflare |
| `src/app` | "Toastable" in the menu, and what it remembers |
| `windows` | Two small programs in C#: `Toastable.exe` and `Toastable-Setup.exe` |

The folder of the program:

```
Toastable.cmd    what the system or a person starts; never changes with a version
Toastable.exe    the same for the menu, without a black window. Windows only
current           the version that runs
versions/0.2.0    server.js, manage.js, its own Node, the app, the runner of scripts
settings.json     where the data is, the port, the name of the task
untried           installed, but it never ran: everything may still be chosen anew
begin             the folder where new, empty tables may be made. Written when somebody wants them, gone once they have run
state.json        what is going on, how others get in, and when Toastable last started in a browser here, as the server says it; trial.json: an update that isn't decided yet; outcome.json: how the last one ended;
                  swap.json: a restored backup is just taking the place of the data
way.json          the address on the internet and its tunnel; tunnel.json: its key; tunnel.yml: what the program of Cloudflare is told
copies.json       the last backups and snapshots, as the server says it: names of bases and folders, never what is in them
lock              held as long as it runs
window            held as long as the app is open; window-show and window-close ask it for something
work              held by a command that changes something; it also marks the folder as ours, so an installation that was cut off can be done again
```

- The app can't delete the folder it runs from. So the last page is shown, the app ends, and `remove` runs on its own (`removeLater` in `src/systems`).
- **Nothing here deletes data.** `remove` takes away files by their names, never the data folder.
- Everything is decided from files that are written whole or not at all, so a power cut at any moment is only another start.
- New folders are closed to other accounts of the computer. The code for the first admin lies in `state.json`.
- To stop it, a file `stop` is written. Windows has no signal for that.
- **A Toastable that is damaged is never taken for a new computer** (`hasLostRecords` in `src/place.ts`). Then `install` refuses, and only a repair or an update goes on, after somebody has said where the tables are.
- **The server is never started without the tables it had** (`lackOf` in `src/tables.ts`), because it would make new ones. Only the file `begin` allows that, and only for its folder. 0.3.0 didn't write one, so without it nothing is made anew.
- If the folder of the tables isn't there, `run` waits five minutes for its disk, then ends and says so in `state.json` (`lack`). It never makes that folder.
- Windows refuses to exchange a file that somebody is reading. That is tried again for a second; if `state.json` still can't be written, the server goes on and the next round writes it.
- `versions/0.2.0.arriving` and `.before` are left by a repair that was cut off. The next one takes them away.
- An update copies the database, not the uploaded files: those never change.
- The only things taken from the server's code are its lock and the types of its messages. How others get in (port and link) comes that way too, so the server answers nothing new to anybody.
- On a computer that only uses the Toastable of somebody else, `settings.json`, `state.json` and `lock` are missing.

Tests use a small made-up server in place of the real one and never register a task or service.
