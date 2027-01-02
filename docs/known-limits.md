# What was tried, and known limits

As of the first version. If you find that something here is no longer true, change it together with the code. What concerns safety is in [SECURITY.md](../SECURITY.md).

## How it was tried

- By `node tools/check-all.ts`: tests, and ways through the app in a real Chrome on Windows 11, with invented data.
- With ten simulated people for a minute in a base of 10,000 and one of 50,000 records (`node tools/load/ten.ts`).
- Reviewed several times by coding agents that had not written the part, also as attackers. No person from outside has reviewed it.

## Never tried

- **Linux and Mac by a person, Docker, a real rented server.** The GitHub workflow in `.github/workflows` runs on both systems. For 0.9.0 both pass everything, Linux also prepared as a rented server on GitHub's computer. The page of the workflow shows how it stands now. Nobody has worked with Toastable on these systems yet. On a Mac with an Intel processor scripts don't work, because `isolated-vm` has no ready-made file for it.
- **Real servers of Airtable and Baserow.** The imports were tried against imitations. How Airtable describes automations, and finer behaviour of its formulas, is partly guessed (`packages/server/src/moving/airtable/README.md`, `packages/server/src/moving/baserow/assumptions.ts`).
- **The real Cloudflare.** The address on the internet was tried with a stand-in for its program.
- **Updates by a click** in an installation that has run for long. They were tried with the real programs and a server that stands in for GitHub (`tools/build/selfUpdateTrial.ts`), on GitHub's Linux and Mac started by the system as for everybody else, and also with all programs ended in the middle, as in a power cut. A container and a Toastable that runs from the source have no button: there the image or the source is renewed.
- **A real provider for signing in** (Microsoft, Google, Okta, Keycloak, Authentik). It was tried with an invented one, and the steps in `docs/developers/sso.md` were not checked at any of them.
- **A real program with an AI** connected to the MCP server. It follows the protocol as described; there is no OAuth yet.
- **A real second device** in the network, and the certificate in the trust store of a phone or another computer.
- **Repairing on a real computer.** The setup file repairs in a rehearsal, and the parts for systemd, launchd, the menus and the tasks of Windows were tried with made-up systems on Windows. The workflow on GitHub has done it for real on Linux and Mac (`tools/build/tryRepair.ts`).
- **A disk that is connected late, or not at all.** Tried with folders that are moved away and come back, on Windows only. A disk that goes away while Toastable runs was never tried.
- **How Toastable opens in a browser** from the setup and the app: tested up to the command and with a made-up browser, on Windows only. A Mac or Linux was never tried.
- **What virus scanners say.** No company has signed the setup file. Microsoft Defender found nothing in those of 0.3.0 and 0.4.0 on 2026-12-28, but its guesses change every day, and other scanners were not asked. In the tests of the setup it sometimes takes the small stand-in for Node, which they build themselves, for `Wacatac.H!ml`; those tests then fail once and pass when they run again. Only signing helps against wrong guesses. Never switch a scanner off for Toastable.
- **The start with Windows** as a scheduled task: 0.3.0 registered it on one real computer and took it away again, but nobody has seen yet that it starts at the next sign-in. Tested only up to the command: switching it off and on while Toastable runs, on all three systems, and for the icon on a real desktop of Linux and what a Mac shows for the Dock. The workflow on GitHub has switched it off and on for real on Linux and Mac (`tools/build/tryDesktop.ts`). The link for the desktop of Windows was made and read again in a folder of its own.
- Real mail providers, a real USB stick or network drive for backups, power cuts, a disk that runs full during a large import, a restore on another computer.
- **Sending an error report with a real mail program**, on any system. The link was tried up to the click; which programs cut it, and what happens without one, is taken from what others wrote. Names of systems, paths and accounts of Mac and Linux were tried on Windows only, with invented ones.
- Other browsers than Chrome and Edge. `node tools/check-flows.ts --older` takes away from Chrome what browsers of 2024 don't have, and all ways through the app work like that; Safari and Firefox themselves were never tried, though Toastable opens in them if they are the usual browser. A real screen reader; names, roles, focus and keyboard are checked by tests.

## Size and speed

- A base has at most 20,000 fields, of them 5000 that are worked out. A table with more than 1000 fields can't be in a snapshot.
- With 50,000 records in a table, a change that all of them show (the name of a client that every project looks up) takes a few seconds, and nobody else can save meanwhile.
- Duplicating a table with 50,000 records and 20 fields takes about 8 seconds, a field with its values 1 to 3. Others wait about 0.1 seconds at a time, 0.3 when the copy of a link opens, and up to 0.6 when a copy is stopped.
- Taking a snapshot of 50,000 records takes about 4 seconds and restoring about 20. Others wait 0.1 to 0.2 seconds at a time.
- The first copy of a sync with 50,000 records takes about 20 seconds, 5,000 changes at once about two. Others wait at most 0.2 seconds at a time (`packages/server/test/syncs/measure.ts`, on Windows 11). A snapshot reads all links of a record at once: one with 160,000 links makes others wait almost a second.
- Calendar and timeline show at most 5000 records in one range.

## Missing or half done

- Going back from 0.7.0 to an older version: pages with fields beside each other, or with the new buttons, can't be read there. Bring back the copy from before the update.
- Records: a value that somebody adds between "this would be lost" and "Save anyway" is lost too.
- Exporting as CSV "as shown": without separators for thousands, because a spreadsheet program doesn't read them everywhere. Which sign Excel expects between columns depends on the region of its computer, not on the language here.
- Notifications: whoever gets access by joining a group, or by an invite with groups, isn't told of it there. News of access don't go out as mails.
- A search finds numbers and dates as they are shown to whoever searches, and as the API writes them: "9.180,50" and "9180.50" in German. The search in the list of a link field and one through the API know only the second.
- Default values: not for links and files. Airtable doesn't tell them, so an import from there comes without. Nothing says before a move that a default value won't fit; the report afterwards does.
- Extensions: of files only a small preview (none of Office files, SVG, HTML, videos, or over 25 MB), and no adding of files; no links to other pages, no choosing of linked records. After one hung, a new start waits eleven seconds, because Chrome ends its process only then. Their closed frame was tried only in Chrome and Edge 159, not in Firefox or Safari; browsers without `connection-allowlist` may look up names that an extension makes up (`docs/decisions/021-extensions.md`).
- Interfaces: deleting through a page can't be undone there, only in the trash of the base. No export button on pages. No list of people to choose from on a page. "Look at it as somebody" works for persons, not for roles.
- Sharing an interface: one open invite for each address, and one interface for each invite. A client has one group in a base, so nobody can be limited there as two clients. Whether a change opens a table to people outside is asked when no rule limits them any more. It isn't asked when a rule is only made wider, when somebody is given a role by hand, or when groups, their members or a role of your own change. Nor when a whole base comes back: it opens what was open before. If a sync that runs by itself would open something, it is refused, and after some tries the sync pauses with a problem. Conditions inside lookups aren't named among the fields that are worked out from hidden records. Whoever gets an account through a provider that doesn't confirm the address comes in without the interface, and opens the link of the invite afterwards.
- Syncs: a table can be the source of 50, and a base can have 200 in both directions together. A link in a copy waits while the sync of the linked table is paused. If a linked table goes to the trash of the source, the copies keep the link as an ordinary field.
- Syncs: a record made through a link of a copy that doesn't match the conditions of the linked table's sync is made in the source, but leaves the copy at once, and the link with it. The log says so.
- Syncs: a link that follows names finds records by the exact text of their first field. A name that several records here have is not linked. In one sync, at most 20 links can follow names. A first field whose value only changes with the time, such as a formula with TODAY(), is noticed the next time that all records are compared.
- Syncs: two or more that feed each other through formulas, without coming to rest, pause after 30 passes. Until then their values have changed as often. One that is part of a circle can be another one than the one whose field makes it a circle.
- Syncs: only between bases of one installation, and only from a base in which one manages access. The page "Syncs" looks again every ten seconds, so in the base of the source a change shows a little later. The builder of interfaces offers "Can be changed" also for a field that a sync only lets people read; the server refuses it.
- Links to look at an interface: an extension can't open a record there, a page from a form can't be shown, and nothing arrives live; the page asks again every minute. They can't be put into another website. What was seen can be copied, and a file that was opened stays with whoever has it. A rule for certain people that is added later doesn't close a link; the list only says that there is one. What people, a sync or an automation write into a field that is shown is shown at once, and so is a new version of an extension; only another way of working out a field needs a new yes. A page that uses a table or field needs one too when that comes back from the trash, unless nothing else changed since it was deleted; restoring says so only in its answer.
- Links to look at an interface: how often one was opened counts each opening of the page, also by the same person. Somebody who has the link can use up its limits for a while; other links and people go on.
- Pictures of looks: the browser removes metadata and makes moving pictures stand still; one sent directly to the API keeps both. The overview per table doesn't count them. On a phone the background of a form isn't seen.
- Changing by link: a record sent again after a broken connection can be created twice. All options of an editable field can be read. An offered record that the search doesn't find is probably linked elsewhere. Whoever can choose a link reads what lookups and formulas make of the chosen record.
- "Show only if": it applies to the window of a record, not to columns, and not to the first field, numbers, charts or extensions. Two views need it twice. The API doesn't know it. For people with an account it is a matter of looks: sorting, search and history can still tell the value. Somebody who can't see a field in a condition can't change, duplicate or export that view. By link, a field comes and goes after saving, not while writing.
- Buttons of a list aren't on the cards of a phone, only in the opened record.
- A stored filter keeps the time zone it was made with.
- Forms: everybody who answers by the same link shares a limit of 1000 answers in an hour. API tokens can't answer forms.
- API tokens for chosen tables: rollups and formulas are worked out once for everybody, so in a chosen table they can show results from a table that isn't chosen. Automations and interfaces can't be read with such a token.
- Automations: "cell value changed" doesn't start for new records; "record created" does. Files can't be copied from one record to another.
- Extensions: the server translates two at once, one for each person, and 20 more can wait; after that it asks to try again.
- Extensions: published versions can't be deleted one by one, and they don't count as used storage.
- Comments written by an AI through a token are not marked as such.
- Imports: CSV files have to be sent again after a restart of the server, and what was set for them is lost. Filters and forms of Baserow are reported and not rebuilt. ZIP files over 4 GB (ZIP64) are refused. Conditions of lookups and rollups are not told by Airtable, so they are reported.
- Mail: a mail can go out twice if the server is killed right after handing it over. Addresses with letters outside of ASCII are refused.
- Emails of automations: no attachments, no hidden copies, no list of allowed receivers. If the server is killed while it hands one over, it may not have arrived; the history says "unknown", and it isn't sent again. An automation that starts with a form and writes to an address from it lets strangers send mails there, up to half of what all automations may send in a day. A mail that waits for the mail server is dropped when whoever published the automation loses the right.
- Notifications of automations: a value that comes out of a script is shown to everybody who is told, because nobody can know which records it is from. Mail programs may make a link out of an address in a value.
- Links by mail: whoever asks for a new password in the last seconds before the server stops gets no mail and has to ask again. The list of invites says "sent" when the mail server took it, not that it arrived.
- The email address of an account can't be changed. Whoever builds that also has to tell the old address.
- PDF previews: pictures in the JPEG 2000 format and some Asian fonts may be missing, and text can't be selected.
- After signing in again, unsaved values wait for "Try again". Signing out in one tab drops unsaved text in the others without a question.
- No IPv6 addresses are offered for the network.
- Signing in with a provider: only at one address of the server. Groups of the provider don't come along, and somebody who is removed there stays here until they are suspended. Whether the client secret is right shows only at the first sign-in. The addresses of Microsoft for several companies at once (`common`) don't work.
- Signing in with a provider: whoever has no password and a provider that doesn't say when they signed in can do nothing sensitive until an admin gives them a link for a password.
- Signing in with a provider: while nobody signs in with a password, a new password by link leaves an account connected that is the person's only way in. If a stranger may have connected it, suspend the person until passwords are allowed again.
- After a restore without the key of the original, the secret of each provider has to be entered again. The page of backups doesn't name them, the command on the server does.
- A person who could once use a secret in scripts may have kept its value. When you share it with fewer people, give it a new value too. A script that is running at that moment keeps the old one until it ends.
- If an administrator resets the password of the Windows account, the key of the secrets can't be opened any more. Restore a backup that has a password then.
