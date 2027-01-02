# windows

Two small programs in C#, because Node alone can't open a window without a black one behind it, or be one file. `tools/build/windowsSetup.ts` makes them with the compiler that every Windows has. That one knows C# 5 and nothing newer.

| File | Job |
|---|---|
| `Setup.cs` | `Toastable-Setup.exe`: carries the whole program, unpacks it, asks the questions of `../src/guide`, cleans up |
| `Launcher.cs` | `Toastable.exe`: opens the app, asks for the administrator for the firewall, makes the links in the menu and on the desktop, says where the desktop is |
| `WindowIcon.cs` | `Toastable.exe icon`: gives the window of the setup and the app its sharp icon, because browsers only draw 16 pixels |
| `OurNode.cs` | Both: starts the Node beside them |
| `Said.cs` | Both: the few sentences before there is a page, in three languages. Not in `packages/words`, which can't be read yet then |
| `app.manifest` | Never as administrator, sharp on every screen |
| `Toastable.ico` | Drawn by `tools/look/icons.ts` |

- **The setup file lies in a folder for downloads, where anything can lie beside it.** So the first line loads libraries only from Windows, and what is unpacked goes into a new folder with a name nobody can guess, for this account and Windows alone. One thing can't be prevented from inside: a file `Toastable-Setup.exe.config` beside it is read by Windows before the first line.
- **Only `netsh.exe` of Windows ever runs as administrator,** with words that stand in `Launcher.cs` and a number between 1024 and 65535.
- `../test/windowsPrograms.test.ts` runs both with a small stand-in for Node. `node tools/build/trySetup.ts` tries the finished file.
