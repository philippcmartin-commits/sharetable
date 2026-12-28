# 028 Invites and new passwords by mail

With a mail server and its own address entered (**Users and settings**, **Email**), ShareTable sends invites and links for a new password itself, and people who forgot their password can ask for one. Without them everything stays as it was: an admin gets a link and passes it on. A link that sets a password is a way in, so in doubt the stricter way was taken.

## When links are mailed

Only if a mail server is entered, the **address of the app** is entered with it, that address has HTTPS (or is this computer), and no restored copy is waiting for a decision. The address in the mail is always the entered one, never the `Host` of a request, and never one that the server found out by itself: with a forged one the link would lead to a stranger.

Added on 2026-12-27: an invite is mailed as the link to join (030). It begins with the entered address. The addresses that the server found out come along only with the fingerprint of its own certificate, so that nobody else can answer there. If the entered address is this computer, the mail says that the link opens only there.

An invite to an interface (032) names the interface in its subject and text.

## Two secrets for one link

The admin still sees the link. The mail gets **a secret of its own** for the same invite or reset. It is made at the moment of sending and is in no line, no log and no backup; the database has its hash. Another try makes another one, and the one before stops. Using either of them uses up both. So mails can wait and be tried again without a secret lying somewhere, and the log of deliveries says that a mail went out, not what was in it.

| Mail | Language | Tried for |
|---|---|---|
| Invite | Of whoever invites, with a line in each of the others that says what it is | 17 hours, as all mails |
| New password, by an admin | Of the account | About 20 minutes: the link lives for one hour |
| Forgotten password | Of the account | About 20 minutes; the hour of the link begins when it is sent |
| Your password was changed | Of the account | 17 hours |

These mails go before notifications, and nobody can turn them off. Names of people and of the installation are text: cut, without line breaks, and never a link.

An invite or a reset is checked again when it is sent: whether it is still open, and whether whoever made it still may. "Send again" makes a new invite in the name of whoever presses it, with everything that inviting needs; the old one stops.

## Forgot your password?

The page to sign in offers it if links can be mailed and passwords are allowed (027).

- **The answer says nothing.** It is the same for every address, and nothing is looked up before it is sent: the request only puts the address into a list in memory. One to three seconds later the list is worked through. The time is random, so that neither the answer nor a slower next one tells whether there was something to do. If the server stops in between, the person has to ask again.
- **The audit log knows why** nothing was sent (unknown, suspended, removed, too often). It never has the typed address: that is sometimes a password.
- **Limits:** one mail for an account and hour, 10 questions for an address of the network (IPv6: a /64) and hour, 100 mails for everybody together and hour. Addresses without an account don't use up the last one, or a stranger could close this way for all.
- **The link** counts for an hour, once, and only the newest. A link from an admin or the command on the server stays beside it: otherwise any stranger could cancel it by asking.
- The secret stands behind the "#", so no server and no `Referer` gets it. The page asks nothing by itself; only the button "Save password" uses the link, because mail programs open links in advance.
- **After it** everything ends as with a link from an admin: sessions, tokens, known browsers, ties that the person made themselves (027). Nobody is signed in. The second factor stays and is asked for. Every change of a password, also in "Your account", is followed by a mail that says so.
- **Without a password** the mail says with which provider the person signs in, and has no link. Otherwise the mailbox would open an account that only the provider should open.

## Who can't use it

Owners, and whoever manages users, settings or the access to something: the same people that 027 never finds by their address. For them the mailbox would be the key to the whole installation, and the administrator of a mail server could take it over. They get a mail that says so. Another admin makes them a link, or the command on the server does. This is asked when the mail is sent and once more when the link is used. There is no switch to loosen it.

An admin may still have a link for such a person mailed. That is a decision of somebody who has all their rights and has just entered a password; the dialog doesn't hide where it goes.

## Not built

There is no way to change the email address of an account, so there is also no note to the old address. Whoever adds one has to send it.

Whoever may invite isn't limited in how many mails that makes. They are trusted with the accounts, and each one is in the audit log.

## Who chooses the mail server

Added on 2026-12-27, after an attack on it. Whoever enters a mail server of their own reads every link that goes through it, and could open the account of any ordinary person. So entering another server, another account there or another address for the links needs `users.manage` beside `settings.manage`, as a provider for signing in does (decision 027). The name of the sender and the other settings of mails need only `settings.manage`.
