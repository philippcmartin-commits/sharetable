# Installing Toastable

Toastable runs on one computer. Everybody else only needs a browser. You need Windows 10 or 11, Linux or a Mac with Apple's own chip, 1 GB of free space and no administrator rights. Only letting others through the firewall needs them.

> Linux and Mac were written without such a computer at hand. GitHub's computers install, repair and start Toastable there, but no person has tried it yet.

## With questions, in a window

1. Download the file for your system from the [newest release](https://github.com/philippcmartin-commits/toastable/releases/latest), and double-click `Toastable-Setup.exe`. On a Mac open `Toastable.dmg` and then Toastable in it. On Linux: `sh Toastable-Setup.run`, or `Toastable-Setup-arm64.run` with an ARM processor such as in a Raspberry Pi.
2. Windows says that it doesn't know the publisher, because the file isn't signed by a company: **More info**, **Run anyway**. A Mac says the same: **System Settings**, **Privacy & Security**, **Open Anyway**.
3. A window asks what you want.

**Create a new Toastable:** say what this computer is and where your tables go. After about a minute Toastable opens in your usual browser and asks for your name and password: you are the first admin. If others shall join, Windows asks for an administrator once, for the firewall. Whoever says no goes on and reads what somebody has to do later. The firewall then lets others in at one single port, and only in networks that Windows calls **private**. If nobody gets through, look there: Settings, Network & internet, your network, **Private network**. Do that only at home or in your office.

**Connect to one that exists:** paste the link that you got. Toastable compares the certificate of the other computer with the link and asks before it installs it, for your account only. Windows shows a warning of its own; choose **Yes**. On Linux you do this step in your browser, and the window says how.

Afterwards **Toastable** is in the start menu, and on the desktop if you leave that box ticked. It shows whether yours is running and since when, who can come in, the last good backup, the free space, the link for others, and every Toastable you are connected to. It never stores a password. Opening a newer setup file updates what is there.

- **Copies of your tables** shows the last backups and snapshots. Nothing can be brought back or deleted there: its buttons open Toastable, where people sign in.
- **Something isn't right** has one button for each of the usual troubles, and says before it disturbs others. A new password can be made there without the old one, because whoever sits at this computer with this account can read the data anyway.

**Which browser:** Toastable opens in the one that your computer uses for websites. In the app, **Open Toastable with** takes another one, only for Toastable. It was tried in Chrome and Edge, not in Firefox or Safari. If nothing appears within 20 seconds, the window says so and offers your other browsers and an address to copy.

> On Linux it asks `xdg-settings` and opens with `xdg-open`; browsers from Snap and Flatpak are found, too. On a Mac it reads the list of the system and uses `open`. If the name can't be read, the window says "your browser". None of this was ever tried on a real Mac or Linux.

**Starting with the computer** is a box in the setup and a switch in the app, on unless you change it. Off means: after the next start of the computer nobody can work with Toastable until somebody starts it, and automations and backups wait. Switching doesn't stop what runs. An update and a repair keep your choice. Only the server starts, without a window.

| | Starts when you sign in | If the computer is always on | Icon |
|---|---|---|---|
| Windows | A task | Sign in once and lock the screen. Starting before that needs an administrator, in the Task Scheduler | On the desktop |
| Linux | A unit of systemd for your account | `loginctl enable-linger <your user name>`, once. Then it runs without anybody signed in | On the desktop, where `xdg-user-dir` says it is. GNOME shows none without an extension, and some desktops ask once whether you trust it |
| Mac | launchd | Sign in once and lock the screen, or let the Mac sign in by itself, which doesn't work with FileVault | Only you can put it into the Dock: pull it there from "Applications" in your user folder |

> On Linux and Mac only GitHub's computers have tried this, and no person yet. On Windows, switching a real task off while it runs was not tried either; if that ever ended Toastable, the app would start it again.

**Repairing it:** if Toastable no longer starts or a part of it is missing, open the setup file of the **same version** again and choose **Repair**. It

- stops Toastable and copies the tables into `before-update` in their folder. Nothing in them is changed, moved or deleted;
- puts back the program files, what starts them, the entry in the menu, and the icon on the desktop if you had one;
- starts Toastable, looks whether it answers, and says what it did.

If the settings are lost, it asks for the folder of your tables. Whether Toastable shall start by itself is only asked if it doesn't now: maybe somebody switched that off on purpose. A newer setup file updates instead, also if the installed one is damaged. An older one does neither. If it still doesn't start, the page says why. If something else already starts under the name Toastable, that stays as it is. It can be stopped or cut off at any moment and done again.

| | What it does about starting by itself and the firewall |
|---|---|
| Windows | A task that is there stays as it is, also one that is switched off. The rule in the firewall is only looked at; if it is missing, a page leads to it |
| Linux | If the unit of systemd is lost but was switched on, it is made again. One that is switched off stays so. It can't look into the firewall |
| Mac | A damaged file for launchd is made again, one that is switched off stays so. If that file is gone, it asks. The Mac itself asks about its firewall |

On Linux and Mac only GitHub's computers have tried to repair, and no person yet.

**If your tables are missing or damaged,** Toastable doesn't start, because it would look as if you had none. If they are on a disk that isn't connected yet, it waits five minutes for it. Then open **Toastable** in the start menu: it asks where the tables are, or shows how to bring back a backup. It only begins with empty tables if you choose that. A copy in `before-update` isn't taken as it is: copy it to another place first.

**Removing it:** in the app, **Remove Toastable from this computer**, or on Windows in Settings, Apps. Your tables stay, and the last page says where. The certificates of others and the opening in the firewall are taken back as well.

The rest of this page is for whoever prefers commands.

## Windows

1. Unpack the folder you downloaded.
2. Double-click `install.cmd`. Windows may ask whether you trust it, because the file isn't signed by a company.
3. After a few seconds an address appears. Open it, choose your name and password: you are the first admin.

The program is now in `%LOCALAPPDATA%\Programs\Toastable`, your data in the folder `Toastable data` in your user folder. Toastable starts whenever you sign in to Windows; `--no-autostart` leaves that out.

Other places, or a second one on the same computer:

```
install.cmd --to "D:\Programs\Toastable" --data "D:\Toastable data" --port 4400 --name Toastable2
```

The data can't be on a network drive or in a folder that is copied to a cloud (OneDrive, Google Drive, Dropbox and others): both damage databases. Backups may go there. If the folder has tables of a Toastable from before, they are copied into `before-update` in it first.

## Linux and Mac

`./install.sh`, with the same options. On Linux, type once `loginctl enable-linger <your user name>`, so that it also runs while you are signed out.

## Every day

The command is `Toastable.cmd` (`toastable` on Linux and Mac) in the folder of the program:

| | |
|---|---|
| `status` | Whether it runs, and where |
| `stop`, `start` | |
| `start --data <folder>` | Where the tables are now, if Toastable doesn't find them any more. With `--empty` it begins with empty ones in that folder |
| `reset-password <email>` | A code for somebody who forgot the password, if no admin can make one in the app |
| `restore --from <folder>` | Puts a backup in place of the data, see below |
| `remove` | Takes the program away. **Your data stays** in its folder until you delete it yourself. Names the certificates of others that this account still trusts |

## Updating

**By a click.** In the admin area, on the page **This server**, under **Newer versions**, press **Update to version …**. Toastable downloads it from the project's page on GitHub, checks that it is signed by whoever makes Toastable, copies the database, and comes back after about half a minute. If the new version doesn't run, the one from before comes back with the data as it was. It works the same on Windows, Linux and Mac, and from version 0.8.0 on.

**By hand**, from any version: double-click the newer setup file. Or unpack the new version and start its `install.cmd` with the same `--to` as before, or without if you never gave one. The database is copied first. If the new version doesn't start, the old one runs again with the old data, and you see the reason.

**What’s new**, in the menu at your name, says what each version brought. Whether there is a newer one, Toastable looks up once a day if you left that box ticked when you made the first account, or switch it on under **Newer versions**. Nothing is installed without a click. The part is missing in a copy that doesn't know where the project lies.

## Repairing

Out of the unpacked folder of the same version, with the same `--to` and `--name` as when it was installed:

| Windows | `program\node.exe program\manage.js repair` |
|---|---|
| Linux, Mac | `program/node program/manage.js repair` |

`--data <folder>` says where the tables are, if Toastable has lost that; with `--empty` it begins with empty ones there. `--autostart` lets it start with the computer from now on; without it, that stays as it is.

## Bringing a backup back

`restore --from <folder with the backups>` shows the copies it finds, asks which one, and asks for its password. Everybody can go on working until the copy is checked and whole. Then it takes the place of the data, and what was there before stays beside it in a folder with `-before-` in its name. Delete that yourself when you don't need it any more.

- **On a new computer:** install Toastable first, then restore into it.
- Everyone has to sign in again. API tokens, open invitations and links to forms are ended.
- Automations, emails and backups wait until somebody who manages the settings says that this copy is the one to go on with. Say so only when the old one doesn't run any more, or both send the same emails.
- Only this computer can reach it at first. [Let other devices in](other-devices.md) again. If the copy had a password, they still trust the certificate.
- A copy without a password doesn't hold the key: secrets of scripts and the password of the mail server have to be entered again, and authenticator apps set up again. The command names them.

## Before others work with it

- **Backups:** choose a folder in the admin area, best on another disk, and a password for them. Without the password nobody can open them, you included. Write it down somewhere else.
- **Your Windows account:** whoever can open it can read the data folder. Use a password or PIN, and switch on device encryption or BitLocker, so that a stolen laptop gives nothing away (Settings, Privacy & security, Device encryption).
- If an administrator **resets** the password of your Windows account, secrets of scripts and authenticator apps can no longer be opened. A backup with a password brings them back.
- [Letting other devices in](other-devices.md)
