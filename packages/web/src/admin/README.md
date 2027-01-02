# admin

The screens for whoever manages users and settings. Every screen is loaded with this folder, only when someone opens it.

- `Admin.tsx` the frame: a heading, and links to the sections the signed-in person may see.
- `Users.tsx` everyone with an account: search, rename, suspend, password links, second factor, remove. `Invites.tsx` open invites and a new one, `Sessions.tsx` where someone is signed in.
- `Groups.tsx` groups with their number of members. `Members.tsx` ticks who is in one, `memberChanges.ts` sends only what was ticked or unticked.
- `Roles.tsx` built-in and own roles, and what each may do.
- `Managers.tsx` who may manage users and who may manage settings.
- `Settings.tsx` the settings of the installation in groups. `settingChanges.ts` what changed and what can't be saved.
- `ImportServers.tsx` the servers in the own network that an import may read, as a part of the settings and as a window for somebody who is moving a base.
- `Audit.tsx` the log, newest first, with filters for who and what.
- `olderPages.ts` "Show older" for both logs: one page at a time, and nothing from an earlier filter.
- `signOutText.ts` who will be signed out by a change of roles, rights or groups. It stands in every dialog that makes one, also in `access`, where only whoever loses something is signed out (`losesText`).
- `SetUpNow.tsx` the choice to set up the account of somebody new right away.
- `ByMail.tsx` the choice to send a link by email, and how that went. `NewPasswordDialog.tsx` a link for a new password, where it can be sent.
- `LinkDialog.tsx` shows a secret invite or password link this once, with a copy button. `ClosedNote.tsx` says while inviting that nobody can come from another computer yet.
- `permissionTexts.ts` a label and one sentence per permission.
- `settingTexts.ts` label, unit, sentence, bounds and default per setting.
- `auditTexts.ts` one sentence per audit action. `auditFailures.ts` the same for a try that failed.
- `details.ts` flattens the details of an audit row into label and value.
- `Server.tsx` how the server is doing: version, space, who is here, staying awake (`StayingAwake.tsx`). `NewerVersions.tsx` in it: whether a newer version is out, and the switch for looking. `InstallUpdate.tsx`: the button that installs it, and how far that is.
- `Backups.tsx` copies of everything: warnings, a copy right now with its progress (`BackupNow.tsx`), when, how many. `useBackups.ts` asks how they are. `BackupFolders.tsx` where they go and how they went, `FolderPicker.tsx` to choose a folder of the computer that Toastable runs on, `BackupPassword.tsx`, `BackupPause.tsx` after one was restored, `backupTexts.ts` their words.
- `Network.tsx` who can reach the server, `NetworkOpen.tsx` the addresses, the link to join and the certificate for other devices, `useNetwork.ts` asks until the door is as wanted, `networkForm.ts` what the form sends and what is said about problems.
- `Email.tsx` the mail server section and the log of deliveries.
- `EmailSettings.tsx` the mail server form, saving, a test mail and turning emails off.
- `EmailLog.tsx` the table of deliveries with show more and reload.
- `Ai.tsx` whether programs with an AI may connect and what they may do. `aiForm.ts` which switch needs which and what is sent, `aiTexts.ts` the words, the address and the command.
- `AiConnect.tsx` how to connect, `AiConnections.tsx` who was connected. `Instructions.tsx` a text for every AI, with what somebody else wrote meanwhile; also in `access`.
- `AiHint.tsx` says on other screens that the door is closed, `aiDoor.ts` whether this person may know.
- `EmailForm.ts` what the form sends, when the password is needed again and the proposed port.
- `EmailProblems.ts` one sentence for each reason a mail did not go out.

`../firstSteps` shows the parts for network, backups, staying awake and inviting too.

Nothing here decides who may see what: the links show only what `signedInAs()` allows, and the server refuses the rest. Dates and numbers are formatted with `Intl`.
