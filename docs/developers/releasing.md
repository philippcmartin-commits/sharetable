# Releasing

For whoever publishes Toastable, or builds an own version for others.

## Before

1. All checks pass on a quiet computer, from a fresh copy of the repository: `node tools/check-all.ts`, also with `node tools/check-flows.ts --older`.
2. `node tools/load/ten.ts --records 50000`.
3. An AI that knows nothing else follows [Setting up, for an AI](setup-for-ai.md) on an empty folder.
4. An update by a click: `node tools/build/selfUpdateTrial.ts <folder that release.ts made>`. And one from the version before, with data in it: `node tools/build/updateTrial.ts <folder of the old one, or its tag>`. It installs the old version in a temp folder, fills it with invented data, installs this one over it, compares every cell, and deletes everything again. It makes no task and touches nothing installed.
5. `docs/known-limits.md` and `SECURITY.md` are still true.

## The number

`0.3.0` for something new, `0.3.1` for repairs only. In `package.json` of the root; that is the one the program shows.

In [CHANGELOG.md](../../CHANGELOG.md) "Not released yet" becomes the number with the date, and a new empty "Not released yet" goes on top. What it says there is what people read in the app and on GitHub, so `node tools/check-docs.ts` is strict about its form, that its newest version is that of `package.json`, and that every step of the database is named. What people read in German and French stands in `docs/changes/de.json` and `fr.json`, below the English line word for word, without its step. The same check names every line of a version with a number that lacks there. Security repairs get a line of their own that says who is concerned and what to do, without a recipe for attackers.

If the version brings steps of the database, `packages/server/test/db/releasedSteps.test.ts` gets a line for it. From then on nobody can change them by mistake.

`repository` in the same `package.json` says where the project lies on GitHub, for example `github:owner/name`. Only with it can admins switch on that Toastable looks for newer versions there. **Set it once the project is public**, and before the first release that people should hear about.

`updateKeys` beside it are the public keys for updates by a click ([decision 040](../decisions/040-updates-by-a-click.md)). An installation takes only what is signed with one of the keys that came with its own version. An own version for others needs a key of its own there, and its own `repository`.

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
| Mac | `Toastable.dmg` | `tools/build/unixSetup.ts`. Tried by the workflow only |
| Linux | `Toastable-Setup.run`, and `Toastable-Setup-arm64.run` for ARM processors | the same. Tried by the workflow only |

```bash
node tools/build/trySetup.ts dist/Toastable-Setup.exe
```

starts that file, answers its questions, asks the Toastable that it made, damages it, lets the file repair it, and deletes everything again. No window opens, and nothing of the computer is changed. What it leaves out needs a person at a computer that may be changed: the question of the firewall, the certificate, the start menu, and the window itself. Do these by hand once for each release, on Windows, a Mac and a Linux.

`tools/build/tryRepair.ts` installs, damages and repairs for real, with systemd or launchd. It only runs on a computer of GitHub (`check.yml`), because it changes the one it runs on. `tools/build/tryDesktop.ts` does the same for the start with the computer, switched off and on while the server runs, and for the icon on the desktop, on Windows as well.

None of these files has a signature that Windows or a Mac knows, and both warn about that. A signature costs money each year, and whoever publishes decides. `packages/setup/windows/Toastable.ico` is drawn by `node tools/look/icons.ts`.

`node tools/build/program.ts` makes only the program, and `node tools/check-flows.ts --built begin scriptRuns` tries it.

## The key for updates

```bash
node tools/build/signingKey.ts create
node tools/build/signingKey.ts copy <file on another disk>
```

The first line makes the key once, in `.toastable-signing` in the folder of your account, and prints its public half for `updateKeys`. On Windows only that account can open it. The second makes a copy behind a password that you type. **Without the key and the copy, no installation takes an update by a click any more.** Never put the key into the repository, into a secret of GitHub, or into a build on another computer: then whoever gets into the account there could send a version to everybody.

To change it, put the new public key beside the old one in `updateKeys` and publish that version, signed with the old key. The version after it can be signed with the new one.

## Publishing

Once, when the project becomes public: in the settings of the repository on GitHub, under **Advanced Security**, enable **Private vulnerability reporting**. GitHub only offers it for public repositories. [SECURITY.md](../../SECURITY.md#reporting-a-security-hole) sends people there, and without it the button is missing.

1. A commit and a tag `v0.3.0` on `main`. The tag has exactly this form, or the app of nobody finds the version.
2. The setup file for each system. `release.ts` makes it on each system; those for Linux and Mac come from the workflow, which has tried them too.
3. The packs for updates by a click, all of them **on the computer with the key**. `release.ts` makes the one for the system there. For the others, take the archives of Node for Linux and Mac from nodejs.org, of the version that the workflow has used, and the list `SHASUMS256.txt` beside them:

   ```bash
   node tools/build/packs.ts --sums SHASUMS256.txt --tried <folder with the packs of the workflow> node-v26.9.0-linux-x64.tar.gz node-v26.9.0-linux-arm64.tar.gz node-v26.9.0-darwin-arm64.tar.gz
   ```

   It says whether they are the same as those that the workflow has tried. The list is trusted because it comes from nodejs.org over HTTPS; its own signature isn't checked. **Never sign a pack that GitHub has built**: whoever gets into the account there could have changed it. `signRelease.ts` refuses packs that weren't made here.
4. The signed file for all packs together, and the text for the release with the SHA-256 sums:

   ```bash
   node tools/build/signRelease.ts dist/Toastable-0.3.0-win32-x64.pack dist/Toastable-0.3.0-linux-x64.pack
   node tools/build/notes.ts 0.3.0 dist/Toastable-Setup.exe dist/Toastable-Setup.run > notes.md
   ```
5. A release on GitHub for the tag, with this text, the setup files, the packs and `Toastable-update.json`. Make it as a draft, and publish it when all files are there: from then on people get it. Leave the heading "Security" as it is: the app marks a version with it as a security repair. A draft or a pre-release is never announced.
6. For repairs of an older line: a branch `0.3` from its last tag. The repair is made on `main` first and taken over with `git cherry-pick -x`.

What was published is never replaced. A mistake gets the next number.

## Steps of the database

A released step is never changed or removed again, on no line. A repair on an older line can't bring a step: its number is taken on `main`. If a repair needs one, people have to go to the newest line, and the release says so.
