# systems

| File | Job |
|---|---|
| `system.ts` | What each system has to offer to keep a server running |
| `windows.ts` | A task at sign-in, without administrator rights |
| `unix.ts` | Linux (systemd, for one account) and Mac (launchd) |
| `autostart.ts` | Whether a system starts us by itself: on, switched off, damaged, missing, or `foreign`: something else under our name. That one is never written over, started or taken away. Decides for all three from what it is given |
| `computer.ts` | Everything else that changes the computer or shows something on its screen: firewall, certificates, menu, desktop, Windows' list of programs, windows. The one place that tests replace |
| `windowsComputer.ts`, `unixComputer.ts` | The same for each system |
| `usualBrowser.ts` | Which browser this computer opens websites with. Only read. One way for each system, given as a value, so all three are tested everywhere |
| `run.ts` | Runs a program and waits, never through a shell |
| `certificateFile.ts` | A certificate as a file for a moment |

Paths go into XML, a unit file and a batch file, each with its own rules for special signs. `../../test/systems.test.ts` has the hard ones.
`linuxSystem`, `macSystem`, `linuxComputer` and `macComputer` take a home folder, so tests on any computer see what they write. `windowsSystem` takes something in place of `schtasks.exe`.
`switchOff` changes only the entry and never ends what runs. Windows says nowhere what happens to a task that runs meanwhile, so `../guide/switches.ts` looks afterwards.
Linux and Mac were written without such a computer at hand: untested until somebody has tried them.

**Administrator rights** are only asked for the firewall, and only by Windows' own `netsh.exe` with fixed words and a checked number. Nothing from a folder that the person can write to ever runs with them.
No test installs a certificate, changes the firewall, or writes into the menu or the registry. What is asked for is compared in `../../test/computer.test.ts`.
