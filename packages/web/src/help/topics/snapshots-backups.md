# Snapshots and backups

A **snapshot** is one base as it was at a moment: tables, records, views, automations, scripts and interfaces. A **backup** is the whole installation, for the day the disk breaks. Neither replaces the other.

## Snapshots

The **Snapshots** page of a base lists them. **Take a snapshot** asks for a name and keeps the base as it is now. One is also taken by itself before a table is removed for good, and once a day when anything changed; how many of those stay, sets an admin (**Snapshots of each base**). One made by hand stays until it is deleted.

**Restore** asks for the name of a new base and makes one next to the old one: nothing is ever overwritten. Automations arrive switched off. Comments, history, secrets of scripts, links to forms and personal views don't come along; the dialog says so. The new base belongs to the person who restored it. Others can open it only with a role in the workspace, and can do no more there than in the old one. **Delete** removes a snapshot for good.

## Backups

**Backups**, in the settings of the installation, copies everything once a day: bases, files, people and settings. It goes into folders that you choose, also on a second disk or stick. **Choose a folder …** shows the disks of the computer that Toastable runs on, and there you can make a new folder too. A copy only counts after it was opened and checked; the page warns after three days without a good one.

With a password every copy is encrypted. The password is stored nowhere, so write it down somewhere else: without it nobody can open a copy. Without a password, whoever gets at the folder can read everything, and the secrets of the installation are left out, so they have to be entered again after a restore. **Back up now** makes a copy at once. **Days to keep** and the hour of the day are set on the same page. If the computer is off at that hour, the copy is made when it is on again.

A backup is brought back at the computer that Toastable runs on, with the command `restore --from` and the folder, never in the browser. What was there before stays beside it. Everyone has to sign in again, and nothing starts by itself until somebody says that this copy is the one to go on with. Try it once on another computer, so that you know it works.
