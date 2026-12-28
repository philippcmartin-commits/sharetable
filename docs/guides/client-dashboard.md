# A dashboard for your clients

Your clients see one page: how far their projects are, files to look at, what waits for their approval, and a form for wishes. Each client sees only what is theirs. They sign in for that, or they get a link and only look. The page is an extension that comes with ShareTable as an example, so you can change everything about it.

## What you need

- **The right to write extensions** in the workspace, and to manage the access of the base. Owners have both.
- **An address that your clients can reach.** At first only your own computer can open ShareTable. [Other devices](other-devices.md) and [on a server](on-a-server.md) say what to do.
- **Four tables.** Names are up to you, and the fields marked with * can be left out:

| Table | Fields |
|---|---|
| Clients | Name |
| Projects | Name, Client (link to Clients), Progress* (percent, or a number from 0 to 100), State* (single select), Done by* (date), What is new* (text), Files* |
| To approve | Title, Client (link), Files*, Decision (single select with "Approved" and "Changes wanted"), Comment (long text) |
| Wishes | Title, Client (link), Details* (long text), State* (single select) |

**Every table needs the link to the client**, because the rules below ask for it.

## By link or with an account?

| | By link | With an account |
|---|---|---|
| Who gets in | everybody who has the link, also if somebody passes it on | the people you invite, each with a password |
| What keeps clients apart | a page for each client with a fixed filter, and a link with only this page | the rules for records in step 2 |
| Look at projects, see previews, open and download files | yes | yes |
| Approve, ask for changes, send a wish | no. The buttons and the form aren't there | yes, with the role Editor |
| Changes of yours arrive | within a minute | at once |
| You see who did something | no, only how often the link was opened | yes, in the history of the record |
| Ending it | switch the link off, give it a password or a last day | take the person out of the group, or suspend the account |

**A link knows no client.** Whoever opens it is nobody in particular, so of all rules only those for **Everyone** count:

- **With the rules of step 2 a link shows an empty page**, because everyone sees no records.
- **If everyone may see the records and only the groups of the clients are limited, a link shows the records of all clients.**

So for a link, do this instead of steps 2 and 4:

1. Leave the four tables without rules, or let Everyone see the records.
2. Make **a page for each client** as in step 3, and give each of the four tables a fixed filter there. For Clients: Name is "Harbour & Co". For the other three: Client has any of "Harbour & Co". Forget none: a table without a filter shows everything in it.
3. Press **Share** above the page and, under **Links to look at it**, **New link**. Choose **only the page of this client**, and allow its extension. Whoever manages the settings has to allow such links first, under **Interfaces by link**.
4. Before the link is made you see the page as strangers will. Look for the names of other clients.

**Don't mix both ways with the same tables.** What everyone may see for the sake of a link, every client with an account may see too, on each page they have. If one client is to approve things, give all of them accounts.

## 1. The extension

1. Open **Extensions** in the menu of the workspace and make a new one. Begin with **Example: Client dashboard**.
2. Look at it in the preview with your tables. Change what you like, by hand or with **Ask an AI**.
3. **Publish** it.

## 2. The rules, before anybody comes in

A page shows every client the same tables. What keeps them apart are rules for records. Without a rule everybody sees all records, so begin with nobody.

1. Make a **group for each client** under **Groups** in the settings of the installation, for example "Client: Harbour & Co".
2. On the page **Access** of the base, in the part for records, make these rules for **each** of the four tables:
   - **Everyone:** no records.
   - **Your team** (a group or a role): all records. Whoever manages the access is never limited.
   - **The group of each client:** only records that match a filter. For Clients: Name is "Harbour & Co". For the other three: Client has any of "Harbour & Co".

A new client later is a new group with four rules. A new table on the page needs rules too.

## 3. The page

1. Make an interface, and in it a new page of the kind **Extension**. Choose the extension.
2. Choose the table and the fields for each of its parts.
3. Say what may be changed. Nothing is allowed by itself:
   - To approve: **Decision** and **Comment** can be changed.
   - Wishes: records can be added, and **Title**, **Client** and **Details** can be changed. For Client, choose which records can be linked: Name is not empty. The rules leave each client only themselves.
4. If your options have other names than "Approved" and "Changes wanted", write them into the settings of the page.
5. **Publish** the page.

## 4. Letting a client in

Press **Share** above the page. [Giving clients their own interface](client-access.md) goes through this window: one address, one group, one link. For this page choose the role **Editor**; with **Viewer** they can look but neither approve nor wish. Give them nothing on the base itself.

The window can also make the group of a new client and its rules from step 2, all at once.

## 5. Try it as a client

Do this before the first client comes, and after each change of rules or pages.

- **See the base as this person**, in the last part of the page **Access**, shows what the rules leave them.
- Better still, make a client that doesn't exist, with an account of its own, and sign in with it in a private window of the browser. Approve something, send a wish, open a file.
- Look for the names of other clients. If one is there, a rule is missing, or by link a filter.

## What a client can see, and what not

| They can | They can't |
|---|---|
| see the records of their client, and of these only the fields that you chose for the page | see other clients, other fields, other pages, or your tables themselves |
| see small previews of pictures, PDFs and texts, open files large and download them | reach a file of a record that isn't theirs, also not with its address |
| with an account: approve, ask for changes, decide again, send a wish | change anything that you didn't allow on the page, or delete something |

Good to know:

- **The server keeps to all of this**, not only the page. Another program with the account or the link of a client gets no more.
- **By link the address of a file is good for a few minutes.** A page that stands open for longer gets new ones by itself, until the link ends.
- **The name of the interface stands above the list of pages**, with an account and by link. Choose one that clients may read. They never see the name of the base.
- **Counts and sums** in formulas and rollups are worked out from all records. Leave them out if they say something about others.
- **The code of an extension can be read by whoever opens it.** Don't write secrets into it or into its settings.
- **Adding files** isn't possible in the dashboard itself. An extension can open the record in the app, and there it works if the field may be changed.
- The closed frame of extensions was tried in Chrome and Edge. Firefox and Safari haven't been tried.

## For an AI that builds or changes this

Read [Extensions](../extensions.md) first. It has all functions, and what the frame doesn't allow. The code of the example is in `packages/extension-kit/examples/client-dashboard`.

- **Never rely on a filter in the code to keep clients apart.** `useRecords('projects', { filter: … })` is for showing. The rules for records decide, on the server. Tell the person if they are missing, and don't publish the page before.
- **Rules through the API:** `PUT /api/v1/bases/:baseId/record-rules` with `{ principal, tableId, records }`. First `{ "type": "everyone" }` with `"none"` for each table, then `{ "type": "group", "id": … }` with `{ "match": "all", "items": [{ "fieldId": …, "operator": "hasAnyOf", "value": [recordId] }] }`. A table without any rule is open to everybody who has the page.
- **A new record has to carry its client.** `create({ title, client: [client] })`: a record that its maker couldn't see afterwards is refused.
- **Ask what is allowed** before you show a button: `may('reviews', 'update', 'decision')`, `may('wishes', 'create')`. Fields marked as optional can be missing: `useField` gives null. By link every `may` is false. Then leave out the buttons and the form, and also words such as "Waiting for you".
- **For a link, a filter of the page keeps clients apart, not a rule for a group.** Ask which of the two ways is wanted before you set up anything.
- **Don't invent a number.** Without a value there is no bar.
- **Files:** `filesOf`, `FilePreview`, `openFile`. There is no address of a file, and no way to fetch one.
- Keep it usable by keyboard, on a phone and in the dark, as it is now: real buttons and labels, `role="status"` for what has happened, and the focus on the heading when the button that had it is gone.
