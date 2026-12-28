# 013 Comments, history and notifications

Decided on 2026-12-25: comments on records in a base and in interfaces, history of records and of comments, notifications in the app, and by email for whoever switches that on. Before the design, public forums and issue lists of Airtable, Baserow, NocoDB and monday.com were searched for complaints. Reddit and G2 could not be read, so this is a sample and not a count.

## What people complain about, and what follows

| Complaint | Here |
|---|---|
| Writing one comment makes someone watch the record for good, and the inbox fills up | Following is a choice. One setting for everything, which a base or a record can override |
| No way to hear only of mentions, everywhere | That is one of the levels, and the default |
| People who only have an interface get links they can't open | The link is worked out for each person when it is opened. Whoever writes a mention sees at once if that person can't see the record |
| Resolved comments disappear, or can't be resolved at all | A resolved thread stays in its place, folded. The count shows open ones |
| Old values can be seen but not brought back | "Restore this value" at each entry, itself an entry |
| Changes by forms or automations leave no trace | Each entry names its cause: person, automation, form, API, import |
| History ends after a few weeks without warning | Kept until an admin sets a limit |
| Nobody can remove a comment of someone who left | Who manages access can. "Removed by" stays |

## Notifications

- **Levels**: `mentions` (default: mentions, replies to me, records given to me), `following` (also comments on records I follow), `all` (every comment in the base, only per base), `off`. A record beats a base, a base beats the general setting.
- **Reasons**: `mention`, `reply`, `assigned` (someone else put me into a field for people that has `notify` on), `comment`; `automation` (a step sends it, and a failed run tells the people chosen for it).
- **Inbox**: grouped by record, unread first, the reason at each entry, "read", "all read", mute this record. The number at the bell comes with the live connection.
- Nobody is told about their own actions.
- Nobody is told twice about one comment. Who was mentioned in any earlier version of it is not news in a later one.

## Rights

- A notification holds IDs, never a name of a record, a value or the text of a comment. The inbox reads those when it is opened, with the rights of that moment. An entry whose record is out of sight is left out, also from the count.
- A mention of somebody who can't see the record is saved as text and tells nobody. The writer is warned, but only about people they could see anyway.
- The inbox counts for the read limit per hour, like every other list of records.
- Mentions are stored in the text as `@[usr…]`, checked on the server. The app draws the name.

## Email

- Off until an admin enters a mail server of their own. The password goes into the protected store for secrets and is never shown again. "Send a test" and a log of deliveries without contents.
- Each person chooses `off` (default), `at once` or `daily`. "At once" waits 5 minutes and puts everything about a record into one mail. What was read in the app by then is left out, and so are records that were muted, went out of sight or were taken away from the person again.
- With news about more than 5 records at once, one mail has them all. Otherwise a change of 500 records would be 500 mails. People take turns in a round, so the many mails of one don't hold up the others.
- **One mail too few is better than the same mail many times.** After the end of the text the mail server has 10 minutes to answer. If it doesn't, or the connection breaks, the log says that nobody knows whether the mail arrived, and it is not sent again.
- A mail says who did what and has a link. It has **no text of comments and no values**, because rights end at a mailbox. An admin can allow the text.
- People choose their names, and the mail comes from the address of the company. So a name in a mail has at most 60 characters, and a space after every dot, colon, slash and "@" keeps mail programs from making a link of it.
- The sender speaks SMTP with Node's own `net` and `tls`, without a new dependency. Never without encryption, except to this computer.

## History of comments

Editing keeps the text before. Everyone who can read the comment sees "edited" and can open the earlier versions. Removing one's own comment removes its text for good after a day, as before; the versions go with it. Removing one of others needs `access.manage` and leaves a line with the name of who did it, and an entry in the audit log.

## Order

Threads with resolve, mentions, edit with versions, restore of a value, inbox, levels, emails; the trigger "comment, reply, mention or resolved" and the step that notifies; comments and history on a page of an interface, with the rights of its reader.
