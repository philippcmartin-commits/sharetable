# 031 Sharing interfaces

Builds on 002 (rights), 017 (interfaces and links to forms), 028 (invites) and 030 (guided setup). Sharing with people and clients is built, see 032. The link to look at an interface is built, see "How the link works". What a link may also change is in 034. Both stand in one window "Share".

## Inviting somebody to an interface

"Share" stands in the head of an interface. Two ways:

- **People**, with an email address and a role on this interface. Whoever has an account gets the role at once. For anybody else one invite is made that carries the role, so nobody has to go through the admin area and then to "Access". It needs `access.manage` on the base, and for a new account also `users.manage`. Who has only the first is told whom to ask.
- **A link to look at it**, below.

Whoever comes in by an invite sees this interface and nothing else, as today.

## A link to look at it

`https://…/v#<secret>`, for anybody who has it, without an account. It works like a link to a form: the secret is stored as a hash, stands behind "#", has a name, an end and a switch.

- **Looking only**, unless whoever makes it allows more (034). No comments, buttons, exports or search in other tables in any case. Filters that the page offers work.
- **The pages as they were published**, with the records of this moment. The builder chooses which pages the link has.
- **It shows what "everyone" may see.** Rules for fields and records are asked for a stranger and not for whoever made the link. Before it is made, the window shows the page as a stranger will see it, and names the fields.
- **Names of people** are "someone", unless a field shows them. No list of people, no IDs that lead anywhere, no name of the base.
- **Files** on the page can be opened through the link and end with it.
- **A password** and an end can be set. A new link begins with an end after 90 days; "never" is a choice.
- **A right of its own**, `interface.share`, which only Owners have at first, and a switch for the whole installation. The audit log says who made, changed and ended a link, and the interface shows how often it was opened, without saying by whom.
- Search engines are told not to list it. Requests are limited by address and by link. A closed, unknown or ended link gives one answer.
- A link can be put into another website only if that is switched on for it, with the names of the websites. **Not built:** the page forbids frames.

## How the link works

**Rights.** A visitor is an actor of its own, `viewLink`. The access service gives it `record.read` on the pages of its link and nothing else, with the rules for everyone; with a link that may change something also what 034 says. Only the routes under `/api/v1/view` know the secret or an address signed for it (037); for all others somebody with a link is somebody without a session.

**Who keeps it open.** A link belongs to nobody, but somebody vouches for it: whoever made it, or last opened it wider. At each request the server asks whether this person has an active account, `interface.share`, and every right that publishing the page needs. If not, the link is closed, or that page is left out. Nothing is deleted: somebody else with the rights switches it on again and vouches from then on. The other way, letting a link live on without anybody who may give this away, would hide a hole nobody looks at.

**Building and showing to strangers are two rights.** The link shows the page as it is published now, not a copy, because clients should see corrections. For each page it remembers a fingerprint of what somebody with `interface.share` said yes to: the settings of the page, how every field is filled that it shows, measures, sorts or filters by, down through everything these draw on, and the rules for everyone. The page is shown only as long as that is the same now. So it doesn't matter who changed what, or on which way.

- If whoever changes something has the right, the fingerprint moves along in the same transaction, but only for a page that was shown a moment before. For a link that is off, over or on trial, or a page in the trash, nothing moves: strangers didn't see the change, so nobody noticed it there. Its page is left out until it is confirmed. After every other change the page is left out until somebody looks at it and confirms it, also if the old state comes back.
- **Bringing back never moves the fingerprint**, whoever does it. Between deleting and restoring somebody else may have changed what the field reads, or a rule. One exception, for undoing at once: the last deletion remembers the whole state before it, and if somebody with the right restores exactly that state, the page is shown again. Restoring can't say anything beforehand, so its answer says which pages are left out.
- A token, a program with an AI or an automation counts as the person it acts for. So the token of an Owner can, without a password, change a formula or publish a page, and strangers with a link see it at once. It can't list, make, change or open links, and no rules. Whoever doesn't want that gives the token to somebody without `interface.share`.
- A sync changes fields in nobody's name, because whoever changes the source may be somebody else than its keeper. If a page shows something else afterwards, it is left out.
- Before a field is changed or a page published, the app says what this means for strangers. For a rule for everyone it says so afterwards.
- A page that is taken back from publishing loses its yes. If somebody without the right brings a page, an interface, a base or a workspace back from the trash, its links are switched off.
- Only naming a page says yes to it. A later end, no password or switching on leave out what was left out, and the window names it.
- This check guards what strangers see by link. The one in 032 guards what people with an account and only an interface see; a change that both concern goes through both in one transaction, and a refusal there leaves every yes here as it was.
- The window sends back which state of each page was on the screen. If there is another one by now, it shows the pages again.

**What is remembered.** Never whether a link is open. Only what a page is: its settings and fingerprint, as long as the tables and fields in memory, the published text and the rules for everyone are the same. The fingerprint is a whole SHA-256: a shorter one could be met on purpose by somebody who may change a page. Whether the keeper may publish a page is remembered until anything at all is written.

**What the fingerprint leaves out.** Names, choices, values and new records: whoever may write into a field that strangers see shows them what they write, and that is what the link is for. That also goes for a sync or an automation that fills a field, although the values come from elsewhere. A new version of an extension runs by itself, because it gets nothing that the page doesn't give it. Copies, imports and views open nothing: a copy has no links, and a page has no view as its source. The switch for the installation opens all links again that were open before; it belongs to whoever manages the settings, and no page is wider than before.

**Opening is hard, closing is easy.** Making a link, other pages, switching on, a later end and taking away the password need all rights and the password of the person again. Switching off, an earlier end, a password and deleting need only `interface.share` or `access.manage`.

**Rules for certain people.** They say nothing about a stranger. A rule "group Harbour sees only Harbour" would hide nothing here, so making a link needs a yes to that. It is also asked where the rule is on a table that is shown only through others: at the end of a lookup, or behind a sum, a count, a formula or the order of the records. A sum counts all records, whoever looks, and the window says so. If such a rule comes later, the list of links says so, and whoever limits a group in "Share" reads which of its tables a link shows all the same. A page with a fixed filter for one client is the way.

**The look before.** It is a real link for half an hour that only the person who makes it gets. So it can't show something else than the link does afterwards.

**A field that a rule hides from everyone** gives a stranger no number, chart or order either, although a page may use it for people with a role. A filter by it goes on limiting, because without it there would be more records.

**What isn't said:** IDs of base and interface, filters, formulas, choices that no visible record has (but all of a field that can be filled in, 034), how many records there ever were, whether something is hidden, that something hidden was changed. Buttons and comments are left out.

**Files.** A picture can't send a secret in a header, so the server signs an address for one file, valid for 10 to 20 minutes. Behind it everything is asked again, so it ends with the link. A page can stand open for longer: the viewer asks for a new address whenever it shows or downloads a file, and a preview in an extension when the old one is refused. If the file or the link is gone it says so.

**The password** is asked once. What comes back for it is signed, counts for 12 hours from then on, also where the page is open the whole time, only for this password, and stays in the tab.

**Extensions** learn that the person has no ID and no name, and can't open a record. New versions of an allowed extension run by themselves, as everywhere; the window says so.

**A restored backup** has all links switched off, and so has an interface that somebody without the right brings back from the trash.

**The switch for the installation is off at first.** A company that never wants this doesn't have to do anything.

## Dashboards for clients

An interface for people from outside, with pages of our own kinds and pages that are an extension (021). They sign in with an account that has this interface and nothing else.

**There already:** a page can be an extension; the server holds it to the tables, fields, records and changes chosen for that page, whoever looks; what somebody changes there arrives live; people with an interface only aren't shown to each other.

**Each client sees only their own records** by a rule for records (002): one group for each client, and a rule for each group. A page with a filter alone isn't enough where several clients share an interface, unless the filter names the person who looks.

**To build:**

- "Share" asks for the group along with the role, and can make a new one with its rule: "sees only records where Client is …". It then shows the page as this client will see it, before the invite goes out.
- Whoever has one interface only lands in it at once after signing in, without lists of workspaces. It can have a name and a picture of its own.
- **Files in extensions** (built): showing and opening files of the records on the page. The app fetches and opens them, never the code itself. That was meant for addresses and originals: the code does get the pixels of a small preview, as it gets the values of the record. The reason and the limits are in 021.
- **Extensions through a link to look at it** (built, also with files): only reading, also with a link that may change something, no person ("somebody" without a name or ID), nothing that opens a record elsewhere. The window for the link says that the code of the extension can be read by everybody who has the link, so nothing secret may stand in it. The builder switches this on for each page.
- **Browsers of clients can't be chosen.** The closed frame was tried in Chrome only. Before this is called ready it is tried in Firefox and Safari too, with the hostile extension of 021, and the guide says what was found. So far Edge was added, which is built on the same engine; neither of the other two was on the computer.
- **An example** (built): a dashboard for clients with progress, files, a list to approve, and a form for wishes, as a start for a new extension, and [a guide](../guides/client-dashboard.md) for people and AIs.

## Where it can be reached

A link only opens if the visitor's browser can reach the server:

| Way | Visitors need | Good for |
|---|---|---|
| Own network, own certificate (018) | the network, and the certificate | the office |
| Private network such as Tailscale | the app of that network | a few colleagues |
| A tunnel from this computer | nothing | trying it out, small use. Works while the computer is on |
| A rented server (009) | nothing | clients, and everything that has to be there at any time |

The setup offers these ways in plain words. For a tunnel Toastable sees a program in front, as with a proxy, so nothing new is opened in the router. **Whoever switches it on is told that the page for signing in is on the internet then**, and is asked for a second factor for every admin first. A tunnel is a service of somebody else with terms of its own: it is never switched on by itself, and its program isn't part of Toastable.

**Built for a tunnel of Cloudflare** (`packages/setup/src/tunnel`, [guide](../guides/public-address.md)), because it is the one that takes an own domain without a monthly price. The domain has to be managed there. Tried with a stand-in only.
