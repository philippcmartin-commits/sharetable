# 030 Guided setup and the desktop app

Builds on 018 (installing, opening the network) and 028 (invites). People who have never set up a server get one file to double-click, which asks simple questions and does the rest. **In version 0.3.0.** The parts for Mac and Linux have never run there.

## One file for each system

| System | File | What it is |
|---|---|---|
| Windows | `ShareTable-Setup.exe` | A small program in C#, made with the compiler that Windows brings, with the zipped program inside. Tried: 44 MB, unpacked in under two seconds |
| Mac | `ShareTable.app` in a `.dmg` | A folder with a start script. Can only be made on a Mac, so the workflow on GitHub does it |
| Linux | `ShareTable-Setup.run` | A script with the packed program behind it |

- **No Electron or similar.** It would add over 100 MB and a second browser that needs security updates of its own. The windows are pages, served on `127.0.0.1` by the Node that comes along, and shown by Edge or Chrome in a window without an address bar, or else in the usual browser. ShareTable itself never opens there, see below.
- That little server takes a free port, answers only with a secret from the address that opened it, checks `Host` and `Origin`, and ends with its window.
- `install.cmd` and `install.sh` stay, for servers and for whoever likes commands. Both ways use the same code.
- Files that aren't signed make Windows and Mac warn. Signing costs money each year and is the choice of whoever publishes.

## The questions

1. **Create a new ShareTable, or connect to one that exists?** If one is installed here already: open it, update it, or connect to another one.
2. *Create:* **What is this computer?**
   - *My own, only for me.* Nothing is opened.
   - *One in an office or at home, others shall join.* The firewall gets a rule for one port in private networks. Windows asks for an administrator then; whoever isn't one goes on without it and reads what to ask for. It also says that the company has to allow this.
   - *One that is always on.* The same, and it is kept awake.
3. Where the data goes, with a good suggestion, and two boxes that are ticked: start with the computer, and an icon on the desktop. Then it installs, and ShareTable opens in the browser of the person, with the account of the first admin.

**First steps** are pages in ShareTable and not in the installer, so they also exist with Docker and on a rented server: the account, letting others in, backups, the first workspace. Each can be left out and is found again later. The installer never sees a password.

## Repairing

Whoever opens the setup file of the version that is installed is offered **Repair**; with a newer file it is an update, also over a damaged one; with an older one neither, because an old program could harm newer tables. The app can't do it: it runs out of the files that would be exchanged. `repair` in `packages/setup/src/repair.ts` is the same as a command.

- **The tables are only ever copied**, first of all. The copy is never put back by itself: the version is the same, so there is nothing to undo, and whatever people entered would be lost. No repair drops an older copy, and no update drops the copy of a repair: the person was told that they may delete it.
- **A folder of tables is never guessed.** If `settings.json` can't be read, or there are no tables where it says, the person is asked. Empty tables only come after a page that says what that means. `install` and `update` refuse to treat such a computer as a new one.
- **Nobody sees an empty ShareTable while their tables are elsewhere or damaged.** The server makes new tables in an empty folder, so it isn't started there, also not when the computer starts. That the file exists says little: it is opened, only for reading, and must have the tables of a ShareTable. Before the first start `begin` names the folder where new ones may be made. An installation of 0.3.0 has no such file, so there it is asked once too often rather than once too little.
- **A disk that comes later** is waited for, five minutes. Then the app and `status` say what is missing, and what one can do: say where the folder is, bring back a backup, or begin anew. That last one is always a choice of its own.
- **A copy that ShareTable made itself** (`before-update`, snapshots, backups) is refused as the folder of the tables. Somebody who searches for `sharetable.db` finds those as well, and everything since then would seem to be gone. Copied to another place it is taken: then somebody meant it.
- **Which version was installed** is said by `current`, or else by what the server wrote last (`state.json`, `outcome.json`).
- **New program files are complete beside the old ones and have run once** before the folders change places by renaming. If ShareTable ran before the repair and doesn't afterwards, the old ones come back.
- **Starting by itself:** nobody can tell whether something that isn't there was lost or taken away on purpose. So a repair only makes it anew where the system still wants to start us: a link of systemd whose unit is lost, a file of launchd that can't be read. What is switched off stays off. In all other cases the person is asked (`systems/autostart.ts`). If something else starts under our name, it stays, and ShareTable is started without the system.
- **The firewall** is only looked at, and only on Windows, where that needs no administrator.

## The link to join

One link does everything: `https://studio.local:4343/join#1.<fingerprint>.<invite>.<other addresses>` (`packages/shared/src/api/joinLink.ts`). An admin copies it where people are invited.

- What stands behind "#" is never sent to a server by a browser.
- **The fingerprint makes it safe.** The app fetches the certificate of the authority from the server, without trusting it, and compares. Only if it is the one from the link it goes on. So the link has to come by a way one trusts, as before the certificate itself.
- Then the certificate is installed for this account of the computer only. Windows shows its own question. It can only vouch for this one computer and private addresses (018), and only for servers, not for signed programs or mails. The app refuses every other one, also with the right fingerprint.
- Without a fingerprint the server has an ordinary certificate, and nothing is installed.
- In a browser the same address shows a page that says what to do: get the app, or install the certificate by hand.
- The page offers the app with `sharetable:` before the whole link (`inApp` in the same file). Any website can open such an address, so the app treats it like something pasted: it asks before it connects or installs anything.
- The server makes the link (`packages/server/src/network/join.ts`), because only it knows its addresses. There is none while nobody would get through: closed, not opened, a certificate that isn't valid today, or only addresses of this computer.
- Nobody searches the network for servers: anybody in it could pretend to be one.

## The desktop app

`ShareTable` in the start menu and on the desktop, on every computer that has it. It shows the ShareTables one can open; "Connect to another one"; and if one runs here: whether it runs, its addresses, start and stop, update, the folder of the data, and the link to join. It stores names, addresses, fingerprints and the chosen browser, never a password or a session.

- **At one look:** since when it runs, who can come in, the last good backup, free space. All of it comes from files that are there and from the disk.
- **Copies of your tables.** The server tells the program that runs it when the last backups and snapshots were made, once at the start and then only when something is different; that one writes `copies.json` in the folder that is closed to other accounts. No open address, and no second program at the database. Names of bases and folders stand in it, nothing of their content, and nothing of it gets into an error report. One can only look: bringing back and deleting need somebody who signs in.
- **Something isn't right:** one button for each trouble. What disconnects others says so first. A repair can't run from inside the app.
- **A new password** is made with `reset-password`, which needs the database for itself, so the server stops for a moment. The code is never shown: the browser gets an address that leads to it once. It gives nobody more than they had: whoever may start the app can read the data folder.
- **Starting with the computer** has one truth, the answer of the system (`startsItself`). The switch shows that and never what somebody chose once. Switching only changes the entry (`/Change`, `systemctl --user disable`, `launchctl disable`), never what runs. Starting before anybody signs in would need an administrator on Windows and Mac, so that is only explained.
- **The icon:** Windows gets a link, Linux a `.desktop` file that is marked as trusted. On a Mac no program may change the Dock, and writing on the desktop needs a permission, so the app only shows where it lies. Whether somebody wanted an icon is remembered for one thing: a repair puts back only a wanted one. Only an icon that leads to this installation is taken away.

## ShareTable opens in the browser of the person

At first ShareTable went on in the window of the setup. That was Edge or Chrome, whatever the person uses, and one that blocked cookies showed a white page (2026-12-28). Now:

- **An ordinary tab of the browser that this computer uses for websites.** The app has "Open ShareTable with" for another one. That choice is ours alone: the setting of the computer is read, never changed, and nothing is downloaded.
- **The window stays** and says where it has opened. After 20 seconds without ShareTable it offers the other browsers on this computer and an address to copy. It says whether the browser never came, or came and ShareTable didn't start in it.
- **How it knows:** the page asks for `/api/v1/session` as its first step. The server tells the program that runs it, which writes the time into `state.json`. No new address, and nothing about who it was. A page that stays white, or that says cookies are blocked, never asks. Of the ShareTable of somebody else it is only known that the browser went there.
- **The code of the first admin and invites aren't in the arguments of the browser**, where other programs could read them. The browser gets an address of the little server that leads on once.

| System | Opens with | Name of the usual browser from | Browsers looked for |
|---|---|---|---|
| Windows | `rundll32 url.dll,FileProtocolHandler` | `UserChoice` for `https` in the registry | Usual folders of programs |
| Mac | `open`, with `-a` for a chosen one | The list of LaunchServices, through `plutil`; without an entry it is Safari | Both folders of programs |
| Linux | `xdg-open` | `xdg-settings get default-web-browser` | Packages of the system, Snap, Flatpak |

If the name can't be read, it opens all the same and the window says "your browser". Newer versions of Windows may keep the choice in another place as well; then the name could be an old one, but the right browser opens. What is decided for each system is tested on all of them; on a real Mac or Linux it was never tried.

## What stays as it is

No port of a router is opened, and nothing looks for a way through it. From outside: a private network such as Tailscale, or a rented server (009).
