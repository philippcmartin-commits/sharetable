# Giving clients their own interface

A client signs in, lands in one interface, and sees their own projects there and nobody else's. This is how to set it up, with an invented agency that has two clients, Acme and Bolt.

## Before you begin

- **Clients must be able to reach your Toastable.** At first only the computer it runs on can. A client outside your network needs an address on the internet: see [on a server](on-a-server.md). [Other devices](other-devices.md) is about your own network. As long as nobody else can reach it, the window says so.
- **You need two rights:** managing access on the base, and managing people for the installation. If you have only the first, the window names who can help.
- **Each table needs a field that says whose record it is.** For example "Client" in Projects and in Invoices. A link to the table Clients or a select field are best, because nobody can mistype them.

## 1. Build the interface

Build the pages and publish them. Only published pages count. [A dashboard for your clients](client-dashboard.md) is an example to begin with, and compares an account with a link that only shows. Under **Name, picture and description** you choose an icon and a colour. Clients see both with the name of the interface, and never the name of your base or workspace.

## 2. Share it

1. Press **Share** above the page.
2. Enter the email address and choose the role. **Viewer** only reads, **Commenter** also comments, **Editor** also changes what the page allows.
3. Tick **They see only what is theirs**.
4. Choose **A new group** and call it "Acme". Everybody from Acme goes into this group later.
5. Say for each table what they see:

| Choice | Use it for |
|---|---|
| **Only records where …** | Tables with records of several clients: Client is Acme |
| **No records** | Tables they don't need |
| **All records** | Tables that are the same for everybody, such as a price list |

**A table without a limit is open.** That's why the window asks about each one and says in yellow what is open. Tables of which only the names show, because a record links to them, are in the list too. If a link to look at the interface shows the same tables, the window says so: a link knows no groups, so no limit counts there.

## 3. Look at it as they will

Press **Look at it as they will**. You see the pages as this client will. Nobody has been invited yet and nothing is changed. Look for names of other clients, in lists, links and numbers. **Stop** leads back to the window, with everything you entered.

## 4. Send the link

**Invite them** shows a link once. Send it to the client, or let Toastable mail it if a mail server is entered. It works once and for seven days. The client chooses a password and is in the interface.

**Or set up the account yourselves.** Tick **Set up the account for them now** and enter the name. The account is there at once, with its group and its limits, and you can choose the person in records. The link then only asks for a password. Until they have chosen one, the list of users says **Waits for a password**, and nobody can sign in to the account. If the link ran out, take **New password link** in the menu of the person.

Nobody in your team chooses or learns the password of a client. That is on purpose: what somebody does with an account is then really theirs.

## Ask for an authenticator app

On the page **Settings** in the admin area:

- **Second factor for clients** asks everyone who has interfaces and nothing else. Also those who are in already, with their next click.
- **Second factor for everyone** asks your team too.

They are led through it once: scan a code with an app such as the one they use for their bank or mail, enter six digits, keep the recovery codes. From then on they enter a code with each sign-in. Somebody lost the phone and the recovery codes? **Remove second factor** in the menu of the person, after you made sure who is asking.

## Your team in a VPN, clients outside

Toastable opens **one** way in at a time: your own network (also a VPN), or an address on the internet. Clients are not in your VPN, so as soon as they come, take [an address on the internet](public-address.md). Your team uses the same address, with or without the VPN. What each person sees depends on their account and not on where they come from, and whoever manages this Toastable needs a second factor there.

Letting clients into the VPN instead is possible, but each of them has to install its program and the certificate.

## Another person, another client

- **Another person from Acme:** the same way, but choose the group "Acme". Its limits are there already.
- **The next client:** a new group with limits of its own. One group for each client.
- **Somebody leaves:** in the window, under **Who can open it**, take them out of the group. They have nothing left in this interface, and are signed out.
- **The client leaves:** take the role away from the group.

## What to watch

- **A new page with another table isn't limited by itself.** So Toastable asks when you publish: the window lists each client with the tables of the page, and you choose there what they see. It refuses to publish as long as a table would be open that you didn't say is open.
- **Taking a rule away opens the table** for the group, and you are asked before. To close something, set the rule to "none" instead.
- **A wider rule isn't asked about.** If you change "Client is Acme" to a condition that fits more records, look at the interface with **Look at it as somebody** afterwards.
- **Totals are worked out from all records.** A formula, rollup or count can tell a client something about others. The window names such fields; take them off the page if nobody may know the result.
- **A filter on a page is no lock.** It narrows down what the page shows. Limits belong into the group.
- **Files and history** follow the records: whoever doesn't see a record gets neither.
- **Signing in with a provider:** if everybody with an address of a certain domain gets an account by themselves, somebody can come in that way before they use their invite. If the provider confirms the address, they have the interface at once. If not, they open the link of the invite afterwards and sign in there.

How it works inside: [decision 032](../decisions/032-sharing-with-people.md).
