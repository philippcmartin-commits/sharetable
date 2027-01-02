# What is new

For people who use Toastable and for those who run it. The page "What's new" in the app shows this file, so write it in plain words, without names of files.
Each version: `## 0.2.0 (2027-01-15)`, below it only these headings, in this order: `### New`, `### Changed`, `### Fixed`, `### Security`. Each line begins with `- `. "(step 11)" at its end: it brings this step of the database. How versions are numbered: `docs/decisions/023-versions-and-own-changes.md`.

## Not released yet

## 0.9.0 (2027-01-01)

### New

- Jump anywhere with Ctrl+K: type a few letters of a base, a table, a view or an interface, and press Enter.
- The first page shows what you opened last.
- Set up the account of a client for them: you enter name and address, and they only choose a password with a link. The account is there at once and can be chosen in records. (step 26)
- An authenticator app can be asked of clients alone: of everyone who has interfaces and nothing else. The setting is off at first.
- The menu of a record in a grid has "Copy link".

### Changed

- Bases without a colour of their own get one each, so that they are easier to tell apart.

### Fixed

- What is typed right after "New record" always arrives. On a slow connection it could get lost when somebody else changed the table in the same moment.
- Whoever has to set up an authenticator app is led to it right after signing in. Until now they saw only an error.
- The pages of the setup and of the Toastable app have even room between buttons, boxes and texts. Some touched each other.
- The logo of the setup and of the Toastable app is sharp in the bar at the bottom of the screen on Windows. The browser had enlarged a tiny one.

## 0.8.0 (2027-01-01)

### New

- Toastable updates itself when you press a button. In the admin area, on the page "This server", choose "Update to version …". It downloads the version from the project's page on GitHub, copies the database, and comes back after about half a minute. If the new version doesn't run, the one from before comes back with all data. This works on Windows, Linux and Mac, and begins with the update after this one.
- Whoever makes the first account can choose right there to hear about newer versions.
- Folders for backups can be chosen from a list, with the disks of the computer and how much is free on them, and a new one can be made there. Until now the path had to be typed.

### Fixed

- Toastable starts quickly on Windows computers with many add-ons for PowerShell, too. There it took up to 20 seconds longer for each step, and the setup sometimes said that it doesn't start.

### Security

- An update by a click is installed only if it is signed by whoever makes Toastable and nothing in it was changed on the way.

## 0.7.0 (2027-01-01)

### New
- A button on a page can change its record, delete it or copy its link. It can ask first, have a colour, and be there only for records that fit your conditions. Rights and rules still count for each click.
- "Make one for this button" creates the automation that a button starts, right where you choose what it does.
- Buttons on dashboards open a page, a form or an address.
- Drag numbers, charts, lists, texts and buttons onto a dashboard and see where they will stand. What is there moves by its title, and a finger works too.
- A new page can begin empty: it shows a canvas, and you drag onto it what you need.
- The fields of an open record on a page can stand beside each other, up to four in a row. While you build the page, drag them where you want them, choose one to set when it is shown and whether it can be changed, and add or take off fields right there.

### Changed
- The sign of Toastable is sharp in the taskbar and other small places.

### Fixed
- A form that fills in an option by itself no longer writes its internal ID after the field has become a text.
- "Undo" in a message takes back only what the message says. It goes away as soon as you change something else.

## 0.6.1 (2026-12-29)

### Fixed
- On a Mac, Shift+F10 opens the menu of a cell without a mouse.
- On a Mac, a folder of the data can't be chosen for backups by writing its name in capitals.
- Connections to other servers no longer fail on a busy computer when one of their addresses answers slowly.
- What you type right after a click on "New record" goes into the new record, also when it takes a moment to arrive.

## 0.6.0 (2026-12-29)

### New
- The setup helps you to put Toastable on a rented server, step by step. On Linux one command does it: it makes an account without rights, installs Toastable, and gets the certificate for your address.
- Forms, interfaces and bases can have their own colours and a logo, forms and interfaces also a picture on top. Text stays readable in light and dark. (step 23)
- The pages of an interface can stand at the side, on top or be hidden, and "Only this page" hides everything around a page or table.
- Share a table or a whole base by link: "Share by link…" in its menu makes an interface and the link in one step. (step 24)
- People with a link can change something without an account, if you allow it. The history names the link.
- Fields with a time can have a time zone of their own, and a base has one that all others follow. A clock beside a field says when it shows another zone than its base.
- A button can open an address that a formula works out for each record, for example a search in a map. On a page it can also open another page of the interface.
- "Show only if": in the window of a record a field can depend on the values of others, in a view and on a page. It follows while you write.

### Changed
- A new logo: a table with toast and a free chair.
- Forms ask which linked records may be chosen, with "All records" as one click, and can show a second field beside the name. The sidebar remembers whether it is open.
- The setup file for Linux on ARM processors is called `Toastable-Setup-arm64.run`, and either file says which one fits.
- Charts put days together by the time zone that the field shows, like the cells. Before, they went by the zone of the base.
- ShareTable is called Toastable now. If you have ShareTable: make a backup, remove it with its setup, install Toastable, and bring the backup back. Settings from the environment begin with `TOASTABLE_`.

### Fixed
- "open-for-proxy" of an installed Toastable takes the option "--before", as the guide says.
- A synced table shows the same times as its source, also if the two bases have different time zones. Tables that are synced already are put right by the update. (step 25)

### Security
- Changing by link is off until somebody allows it in the settings. Existing links stay for looking only.
- A lookup shows nothing of a field that has become a button. Time zones that can't be displayed are refused.

## 0.5.0 (2026-12-28)

### New
- An address on the internet: in the setup and in the app you type your domain and a word in front of it, and people anywhere open Toastable at an address such as app.example.com. It uses a free tunnel of Cloudflare, where your domain has to be managed. You still decide in Toastable who may see what.

### Fixed
- On Linux scripts run now. Before, the program that runs them ended at once.
- A repair no longer says now and then that Toastable doesn't answer although it runs.

### Security
- An address on the internet is only opened once everybody who manages Toastable has a second factor.

## 0.4.0 (2026-12-28)

### New
- Repairing: if Toastable no longer starts or a part of it is missing, open the setup file of the same version and choose “Repair”. It puts back the program files, what starts them and the entry in the menu, and says what it did. Your tables are copied first and stay as they are.
- If Toastable no longer knows where your tables are, the setup file asks you for their folder. It never begins with empty tables without saying so.
- “Send an error report” where something fails, in the app and in the setup: it shows all of the report, without names, contents or addresses, and opens your own mail program. Toastable itself sends nothing, and an admin can switch it off.
- Toastable on the desktop, if you want it: the setup asks, and the app has a switch for it. On a Mac it says how to put it into the Dock.
- The app shows at one look since when Toastable runs, who can come in, the last good backup and the free space.
- “Copies of your tables” in the app shows the last backups and snapshots. To bring something back you sign in to Toastable as before.
- “Something isn’t right” in the app has a button for each of the usual troubles: restart, another browser, others can’t get in, a forgotten password, a repair, an error report. It says so before others are disconnected.
- Starting with the computer is your choice, in the setup and with a switch in the app. An update and a repair keep it.

### Changed
- Toastable opens in the browser you use for websites, in an ordinary tab, on Windows, Mac and Linux. In the app you can choose another one with “Open Toastable with”.
- The window of the setup stays open and says where Toastable has opened. If nothing arrives within 20 seconds, it offers your other browsers and an address to copy.

### Fixed
- A newer setup file also updates a Toastable that is damaged. Before, it could take it for a new computer.
- A browser that blocks cookies says so and shows which address to allow. Before, the page stayed white, also at the end of the installation.
- If Toastable no longer finds your tables, or they are damaged, it says so and asks where they are, or shows how to bring back a backup. Before, it could start with empty tables as if you had never had any.
- If your tables are on a disk that isn’t connected yet when the computer starts, Toastable waits a few minutes for it.
- On Windows, Toastable could stop when another program was just reading one of its small files.
- If something else on the computer already starts under the name Toastable, that is no longer replaced or started in its place.
- When there is too little space for the copy before an update, the setup says so.

### Security
- The code for the first account and invites no longer stand in the command that starts the browser, where other programs could read them.

## 0.3.0 (2026-12-27)

### New
- One file to install Toastable: open it and answer a few questions. It makes a new Toastable or connects this computer to one that exists.
- The Toastable app: it shows whether your Toastable runs, its address and the link for others, starts and stops it, and opens the Toastables of others that you use.
- The first steps: after the first account Toastable leads you through letting others in, backups and the first workspace. Each step can be left out and is found again under “Users and settings”.
- Links to look at an interface: anybody who has one sees the pages you choose, on a computer or a phone, without an account and without being able to change anything. Before a link is made you see the pages as strangers will, and read which fields they show. (step 21)
- Such a link can have a password, ends after 90 days unless you choose something else, and can be switched off at any moment. An extension runs there only if you allow it for its page. Whoever manages the settings has to allow these links first, under “Interfaces by link”.
- Such a link never shows more than somebody with the right for it has looked at: if somebody else changes a page, or a formula behind one of its fields, the page is left out until it is confirmed. Before such a change the app says so. The same goes for a field or a rule that changed while a part of the page was in the trash.
- One link brings another computer here. Each invite has it, also the one by email, and the page “Network” has one without an invite. In a browser it shows a page that says what to do.
- Share an interface with somebody by email: enter the address, choose a role and send one link. Whoever accepts lands right in that interface. (step 22)
- Clients see only what is theirs: for each table you say which records a client may see, the window tells you what stays open, and you can look at the pages as they will before the invite goes out.
- Nothing opens to clients by accident: before you publish a page, bring something back from the trash or remove a rule, Toastable says which tables people from outside would see whole. When you publish, you can limit them right there, and read what it means for everybody with a link.
- An invite also works for somebody who has an account by now, and an account made by signing in with a provider takes an open invite along.
- An interface can have a picture, made of an icon and a colour. People from outside see it with the name of the interface, and no longer the name of the base.
- Toastable can be removed in its app, too. Your tables stay, and the app says where.
- Extensions can show small previews of files, and open them large in the app, where they can be downloaded.
- A dashboard for your clients as an example of an extension: progress, files, what they have to approve, and a form for wishes. A guide says how each client sees only what is theirs, with an account or by link.

### Changed
- Whoever has only one interface opens it at once after signing in, without the list.
- Whoever invites somebody while only this computer reaches Toastable is told so, instead of getting a link that doesn’t work for the other person.
- Installing Toastable over tables that are there copies them first, as an update does.

### Fixed
- PDF files also open in browsers from 2024.
- After choosing another port for the network, the page no longer shows the problem of the port before.
- The installation also refuses network drives that have a letter, and Google Drive. Both damage tables.
- Installing Toastable a second time in another folder no longer keeps the first one from starting: the installation says where that one is.

### Security
- The certificate for other devices now says that it is only for servers. If you opened the network with version 0.2.0, make a new certificate on the page “Network” and install it on the other devices. The app doesn’t accept the old one.

## 0.2.0 (2026-12-27)

### New
- Extensions: own parts for pages and bases, written with React and Tailwind, shared in a workspace. (step 12)
- An editor for them in the app, with a preview, examples, and a way to have an AI write them.
- The trash of a base can show only its interfaces, pages or extensions.
- Syncs: keep a table of one base in another one, one way or both ways, with only the fields and records you choose. You see beforehand who will be able to see what, and each sync says how it is and what it did. (step 11)
- Syncs take linked tables along: for each one you choose whether it comes too, so that the link stays a real one, or only the names. Names you have can become real links later, from the menu of the field.
- Names that a sync brings can be linked to a table of your own base. The link follows them, makes missing records if you want, and never changes the other base. (step 20)
- In a synced table, "Add a link to another table" is in the menu of each field, also with a new table.
- "Show dependencies" in the menu of a column: what uses this field, what it uses itself, and from there step by step further. The dialogs for changing and deleting a field have it, too.
- A guide for beginners, `START-HERE.md`, also in the folder of the installer.
- Documentation for developers, and a guide with which an AI can set Toastable up.
- "What's new" in the menu at your name: what each version brought. After an update a small dot leads there once.
- Toastable can look once a day whether there is a newer version. It is off until an admin switches it on, and it never installs anything by itself.
- Whoever changes their own copy can add tables to its database that later updates leave alone.
- Secrets for scripts can be shared: only you, people and groups that you choose, or everybody who may write scripts in the base. The secrets you have stay shared with everybody. (step 13)
- API tokens for single tables, also for connecting an AI: for each table you choose what the token may do, such as only read or only add. Tokens you have keep exactly what they had. (step 14)
- The app speaks German and French besides English. Everybody chooses in "Your account" or below the sign-in, and emails come in the same language. Numbers look as in that language too, "9.180,50 €" in German, and are read like that when you type or paste them. (step 15)
- A token can be changed later. Less counts at once, for more you enter your password again. The list of tokens, and the one of connected AIs for admins, say what each may do.
- The page "API" of a base shows what is possible with one of your tokens.
- People can sign in with an account they have at a provider, such as Microsoft, Google, Okta, Keycloak or Authentik (OpenID Connect), and accept invites with it. Admins connect it on the page "Signing in"; they can also let nobody but owners and themselves use a password. Not tried with a real provider yet. (step 16)
- Records can be duplicated: from the menu of a row, from an open record, or all with a tick at once. The copy has everything you can fill in yourself, files too. Comments and the history stay with the original.
- While you choose linked records, you can make one that isn't there yet: type its name and choose "Create". The same for options, if you may change the field. Others read whom to ask.
- "New record" also stands in the bar above a view and above a list on a page. A new record stays where you see it until you choose another one, also when a filter or the search would hide it.
- Rows with a tick have a bar that says how many they are and duplicates, copies or deletes them. Copying takes every column that is shown.
- The first field of a row shows how many comments the record has. A click on it opens them.
- An empty date field shows an example in its own format. On a phone, screen readers say the names of the buttons above a view. The window of a finished sync no longer says that the rest is still coming.
- The search in a table finds numbers and dates as you see them, such as 9.180,50 or 19.04.2026 in German, and still as digits with a point and as 2026-04-19.
- An address that a formula or a lookup makes is a link, if it is the whole text and begins with `https:`, `http:` or `mailto:`.
- A link field that takes one record saves at once when you choose one, and the new one replaces the old. Until now you could choose two, and saving was refused.
- Toastable can send invites and links for a new password by email, and whoever forgot their password can ask for one on the page to sign in. For that an admin enters a mail server and the address of the app on the page "Email". Owners and admins get no link this way. After every change of a password an email says so. (step 17)
- Automations can notify people: in their notifications, and by email for those who want that. Everybody reads only the values that they may see. (step 18)
- Automations can send emails to any address, with values from the records, once an admin has entered a mail server. That needs the new right "Send emails", which only Owners have at first. Limits keep a wrong automation from sending too much. A test shows the email instead of sending it, and the history says who got it.
- "Access" in the menu of a workspace: roles and separate rights for all its bases, which base has something different, and why somebody may do what where.
- Whoever is given a role or a right finds it in their notifications: who gave it, and where. (step 19)
- "Duplicate base" in the menu of a base: a new base next to it, with or without its records. What stays with the original is said before.
- Exporting as CSV asks what stands between the columns, with the sign suggested that Excel expects in your language, and whether numbers and dates are written as shown.

### Changed
- Somebody who gets more rights stays signed in. Whoever loses something is signed out at once, as before, and the page for signing in now says that this can be the reason.
- Before a field is deleted, the question also names the pages, access rules and extensions that use it. Whoever may change fields also reads when something they can't see uses it.
- A new secret is only for whoever made it, until they share it. Only they, or whoever manages the access to the base, can replace or delete it.
- Changing, testing or publishing a script with a secret needs the right to use that secret. Automations that run go on as before.

### Fixed
- The audit log says of a failed sign-in, and of everything else that failed, that it failed.
- On a phone the trash, the extensions of a workspace, the notifications and the people with access fit on the screen.
- A base without tables has a button for the first one, and “Add an extension” leads to where extensions are written.
- The first view of a new table and snapshots that are taken by themselves are named in your language. Moving a base to the trash is called the same everywhere.
- An Excel file, a picture or another file that is no text was read as a CSV file and gave nonsense. Now it is refused, with what to do instead.
- A backup that ended in just that moment was shown as if it had made no copy, until the page was opened again.
- What you type right after making a new record goes into the new record. Before, it could overwrite the cell that was chosen until then.
- A record that is edited and then deleted leaves no empty row behind.
- A search that finds nothing says so, instead of "No records yet."
- An automation that only updates records no longer needs the right to create them as well.
- A script with many secrets that begin alike no longer keeps everybody else waiting for up to a second.

### Security
- Choosing another mail server needs the right to manage people beside the right to manage settings, because links for passwords go through it. So does saying that a provider checks a second factor.
- Whoever restores a snapshot owns the new base only if they have all rights of an Owner in the old one. Before, somebody with a role of your own that has no export could get it that way.
- A server behind two programs, such as Cloudflare and then nginx, can be told so. Before, all visitors counted as one there, and one of them could lock out the others.
- On Linux and Mac no other account of the computer can read the files of Toastable, also in a folder that was there before.
- Somebody who builds automations but may not use a secret could find it out letter by letter, if a script with this secret writes something to its console that they decide, such as the name of a record. Only a whole secret is hidden now, and where a very long line of the console is cut, a little more of it is left out. If people you don't trust with your secrets could do this, give those secrets new values.
- What is left of a deleted secret is wiped from the files by itself, even if another program was holding them at that moment. It was encrypted before, too.
- A text with a quote in front of a formula could still be run by a spreadsheet program that parts the cells of an exported CSV file by semicolons. Such texts are marked now, too. Files you exported before stay as they are, so export again what you want to open there.

## 0.1.0 (2026-12-26)

### New
- Tables with 29 types of fields, shown as a grid, board, calendar, gallery or list.
- Working together: changes appear at once, comments, mentions, notifications, and a history of every record.
- Rights with roles, groups and rules for single tables, fields and records.
- Interfaces and forms, also by link.
- Automations, and scripts that run apart from the server.
- Snapshots of a base, and backups of everything.
- Moving in from Airtable, Baserow, CSV and ZIP files.
- An overview for admins, and a door for your own AI.
