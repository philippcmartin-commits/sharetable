# Releasing

For whoever publishes Toastable, or builds an own version for others.

## Before

1. All checks pass on a quiet computer, from a fresh copy of the repository: `node tools/check-all.ts`, also with `node tools/check-flows.ts --older`.
2. `node tools/load/ten.ts --records 50000`.
3. An AI that knows nothing else follows [Setting up, for an AI](setup-for-ai.md) on an empty folder.
4. An update from the version before, with data in it: `node tools/build/updateTrial.ts <folder of the old one, or its tag>`. It installs the old version in a temp folder, fills it with invented data, installs this one over it, compares every cell, and deletes everything again. It makes no task and touches nothing installed.
5. `docs/known-limits.md` and `SECURITY.md` are still true.

## The number

`0.3.0` for something new, `0.3.1` for repairs only. In `package.json` of the root; that is the one the program shows.

In [CHANGELOG.md](../../CHANGELOG.md) "Not released yet" becomes the number with the date, and a new empty "Not released yet" goes on top. What it says there is what people read in the app and on GitHub, so `node tools/check-docs.ts` is strict about its form, that its newest version is that of `package.json`, and that every step of the database is named. What people read in German and French stands in `docs/changes/de.json` and `fr.json`, below the English line word for word, without its step. The same check names every line of a version with a number that lacks there. Security repairs get a line of their own that says who is concerned and what to do, without a recipe for attackers.

If the version brings steps of the database, `packages/server/test/db/releasedSteps.test.ts` gets a line for it. From then on nobody can change them by mistake.

`repository` in the same `package.json` says where the project lies on GitHub, for example `github:owner/name`. Only with it can admins switch on that Toastable looks for newer versions there. **Set it once the project is public**, and before the first release that people should hear about.

`bugs.email` beside it is the address that error reports are written to. It gets into the built program and can be read by everybody who has it. If it is missing, nobody is offered to send a report. Try the link once with a real mail program before you publish a new address.

## Building

```bash
node tools/build/release.ts
```

makes the folder that people download, with the Node that runs this. So use the newest Node 26. It is made on each system for that system: `.github/workflows/check.yml` does it on Windows, Linux and Mac.

Beside the folder lies the one file to double-click, with the same program in it:

| System | File | Made with |
|---|---|---|
| Windows | `Toastable-Setup.exe` | `packages/setup/windows`, by the compiler that every Windows has |
| Mac | `Toastable.dmg` | `tools/build/unixSetup.ts`. **Never tried** |
| Linux | `Toastable-Setup.run`, and `Toastable-Setup-arm64.run` for ARM processors | the same. **Never tried** on a Linux |

```bash
node tools/build/trySetup.ts dist/Toastable-Setup.exe
```

starts that file, answers its questions, asks the Toastable that it made, damages it, lets the file repair it, and deletes everything again. No window opens, and nothing of the computer is changed. What it leaves out needs a person at a computer that may be changed: the question of the firewall, the certificate, the start menu, and the window itself. Do these by hand once for each release, on Windows, a Mac and a Linux.

`tools/build/tryRepair.ts` installs, damages and repairs for real, with systemd or launchd. It only runs on a computer of GitHub (`check.yml`), because it changes the one it runs on. `tools/build/tryDesktop.ts` does the same for the start with the computer, switched off and on while the server runs, and for the icon on the desktop, on Windows as well.

None of the files is signed. Windows and Mac warn about that. A signature costs money each year, and whoever publishes decides. `packages/setup/windows/Toastable.ico` is drawn by `node tools/look/icons.ts`.

`node tools/build/program.ts` makes only the program, and `node tools/check-flows.ts --built begin scriptRuns` tries it.

## Publishing

Once, when the project becomes public: in the settings of the repository on GitHub, under **Advanced Security**, enable **Private vulnerability reporting**. GitHub only offers it for public repositories. [SECURITY.md](../../SECURITY.md#reporting-a-security-hole) sends people there, and without it the button is missing.

1. A commit and a tag `v0.3.0` on `main`. The tag has exactly this form, or the app of nobody finds the version.
2. The setup file for each system, the folder as a ZIP file, and the text for the release with their SHA-256 sums:

   ```bash
   node tools/build/notes.ts 0.3.0 Toastable-0.3.0-win32-x64.zip Toastable-0.3.0-linux-x64.zip Toastable-Setup.exe > notes.md
   ```
3. A release on GitHub for the tag, with this text and the files. Leave the heading "Security" as it is: the app marks a version with it as a security repair. A draft or a pre-release is never announced.
4. For repairs of an older line: a branch `0.3` from its last tag. The repair is made on `main` first and taken over with `git cherry-pick -x`.

What was published is never replaced. A mistake gets the next number.

## Steps of the database

A released step is never changed or removed again, on no line. A repair on an older line can't bring a step: its number is taken on `main`. If a repair needs one, people have to go to the newest line, and the release says so.
