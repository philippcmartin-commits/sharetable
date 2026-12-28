# 018 Moving in, snapshots, backups, installing

Builds on 008 (MCP), 009 (hosting), 010 (moving in), 012 (snapshots). This says how.

## The parcel

One base as a folder (`packages/shared/src/moving/parcel.ts`). **Readers** write one, **packing** makes one of a base here, **unpacking** makes a new base of one. There is one way in, so a rule is written once.

- **Unpacking always makes a new base, in slices, and is only visible when it is complete.** Until then the base is marked as arriving: nobody sees it, no automation starts, no event is written for its records. A crash or "Stop" removes what is there at the next start.
- **Every ID is new.** IDs of tables, fields, views, options, records, pages and automations are replaced wherever they stand, also inside formulas, settings and scripts. Two imports of the same base never touch each other.
- **A parcel comes from outside, whoever made it.** Each part goes through the same checks as a request. What doesn't pass goes to the report, not into the base, and never stops the rest.
- **Order:** tables with all their fields, checked in memory first, then records with their files, links, results, then views, automations and pages. Calculating once at the end is what makes 50,000 records quick.
- **People** are matched by ID in a parcel of ours, by email address only if whoever unpacks may know that person here, and otherwise stay as a name without an account.
- **What was published is published again** if it would pass the check of a request now. Automations arrive switched off all the same. Secrets that scripts need are named in the report.
- **One move at a time in a workspace, two in all.** The rest waits.
- **The comparison is the last step.** Counts of tables, fields, records, links and files on both sides. Results that were worked out here against `shown`, per field: how many differ, with ten examples.
- The report stays with the base and can be downloaded. It may hold names and values, so only people with `access.manage` on the base see it.

## Airtable

- The person enters a token, sees the bases it opens, chooses one, sees a dry run, and starts. The token is kept in memory only, until the import has ended, and is in no log, no job and no error.
- **Only addresses of Airtable are asked** (the two of its interfaces, and those that it names for files, https only, no redirect to another place in the local network).
- Tables, fields, records, comments of records if wanted: the Web API. At most 4 requests a second, waiting when it says so, going on after a break where it stopped.
- **Views:** names, types and columns come along. The API doesn't give filters, sorts and groups. They are listed in the report.
- **Automations:** the Web API doesn't give them, but Airtable's own MCP server does with the same token. Only its two reading tools are called, from a fixed list. If Airtable refuses that, the import goes on and says so. If it doesn't answer at all, the import ends and can be started again.
- **Interfaces and forms** are listed with their names, not rebuilt.
- Formulas are translated where a function is named or works differently; what can't be becomes a text field with the last values, and the original stands in the report.
- Scripts come along as text. Calls to Airtable's own web address are named with their line, because they would still write to Airtable.
- Steps for email, webhooks and other services are left out and stand in the report as they were. A setting that has no counterpart stays open, with the original in the note of its step.

## Baserow, CSV and others

Baserow by address and token. Which routes a token may use has to be tried against a real server first; without one this reader is called untested. An address in the own network has to be allowed by somebody with `settings.manage`, as for scripts. Many CSV files at once make one base. For everything else a parcel can be uploaded as a ZIP file, and the help has a page that an AI can follow to write one (`docs/writing-a-parcel.md`), with a check that tries a parcel out (`tools/check-parcel.ts`).

## Snapshots

A packed base in `snapshots/`, encrypted with the key of the installation, because it holds what rules hide. Files are not copied; the snapshot keeps them from being removed. Secrets of scripts, allowed addresses, form links, tokens and roles don't come along. Rules and roles inside of the base are in the file next to the parcel, only for limiting a restored base (012).

## Backups

- **What:** the database, taken with SQLite's own backup function while people work, and the files. Files never change, so each one is stored once and shared by all copies. 14 daily copies.
- **Where:** a folder that somebody with `settings.manage` chooses, also on a second disk or stick. If it isn't there, the next round tries again and the app says so. More than one folder is possible.
- **When:** once a day at an hour that can be chosen, and as soon as possible if that was missed. The first one comes right after a folder or a password was set.
- **Encrypted if a password is set** (scrypt, AES-256-GCM in pieces with their order bound in). A folder on another disk than the data asks for one and says what happens without. The key file can't come along as it is, so the key goes along, closed with the same password; without a password it stays out, and secrets have to be entered again after a restore.
- **The password is stored nowhere**, not even closed. Setting it makes a random key for the lists and one finished key file that lies in each copy. The server keeps the first one closed with its own key, and that is all it needs. So nobody can read the password out of the server, and an old copy keeps the password it was made with.
- **Each file has a key of its own,** which stands in the encrypted list. A new password needs no file to be written again, and a file that has gone bad on the stick can be made again to the last byte.
- **A copy counts only after it was tried:** opened, `integrity_check`, compared with its list of checksums. Everything older is read again within 14 days. What has changed is mended from the data folder, and if that isn't possible the copy doesn't count any more. Only good copies push out older ones.
- **All of it runs in a thread of its own** and rests after every megabyte, because a busy disk made everyone wait who saved something.
- **Restoring** is a command on the server's own screen, never in the browser, into an empty data folder. The running installation is never overwritten. Everything is checked before the first byte is written. All sessions, tokens, form links and open invitations of the copy are ended.
- **Nothing starts by itself in a restored copy** until somebody with `settings.manage` says that it is the one to go on with, because the original may still be running beside it: automations are off, emails and backups wait. Then exactly the automations go on that were on, from that moment. It has a name of its own in the backup folder.
- Files newer than the copy can't be there, because the folder was empty.
- The app warns administrators after 3 days without a good copy and below 5 GB of free space.

## Installing and updating

- **Program and data are two folders.** Each version has a folder of its own with its own Node; `current` names the one that runs. An update puts the new one beside it, takes a backup, starts it, asks it whether it is well, and goes back to the old one and the backup if not. The database is changed by an update only after that backup.
- **Windows:** a script without administrator rights, starting with a task at sign-in. Starting before anybody signs in needs administrator rights; the command is prepared and explained. **Linux:** systemd. **Mac:** launchd. **Container:** optional.
- **Who judges an update:** the program that keeps the server running (`packages/setup`), from small files that are written whole or not at all. If the new version doesn't stay up for ten seconds, the copy of the database goes back in place and the old version runs again, also after a power cut in the middle. If the new version doesn't even start that program, the installer does the same.
- **The data folder** must be a real folder of this computer: no network drive and no folder that is copied to a cloud, because both damage databases.
- What the program needs is built into one file, except for `isolated-vm`, which is brought along for the system it runs on.

## Opening the network

- Off at first: `127.0.0.1`. Two ways to open it, both chosen in the settings on the server's own computer or by somebody with `settings.manage` and their password: **own certificate**, or **a proxy in front** that is named.
- The own certificate comes from a small authority that is made on this computer (written with `node:crypto`, no package). Its key is closed like the other secrets, the authority can only speak for this computer's names, and other devices install its certificate once. The guide says how, for Windows, Mac, iPhone and Android.
- Without HTTPS nothing but this computer gets an answer. Host names that aren't on the list are refused, so a foreign page can't reach the server through a name of its own.

## The admin's page

Address to open, a QR code for phones, who is connected, free space, last backup, version, warnings, and "keep this computer awake" (off at first).
