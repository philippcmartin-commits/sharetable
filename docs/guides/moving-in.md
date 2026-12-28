# Moving in from other programs

An import always makes a **new base**. Nothing that is there is changed, and nobody sees the new base before it is complete. Afterwards a report says what came along, what is different and what is missing, and compares results that were worked out again. “Counted on both sides” has the numbers of the other program, so whatever got lost on the way shows there, too.

You need the right to make a base in the workspace. Then “Move a base here” is on the page with the workspaces, beside “New base”. Before anything happens you see what comes along and what doesn’t. You can leave the page while it runs.

## Airtable

**This was only tested against an imitation of Airtable, never with the real one.** Compare the numbers of records and a few of them before you rely on it.

ShareTable reads the base with a personal access token, which is like a key for one purpose. Make it at `airtable.com/create/tokens`, with access to only the bases you want to move and these rights:

| Right | For |
|---|---|
| `schema.bases:read` | Tables, fields and views |
| `data.records:read` | Records and files |
| `data.recordComments:read` | Comments, only if you want them |

In a base of a company, an admin of Airtable may have switched off access with tokens. Then Airtable refuses it, whatever rights it has.

ShareTable forgets the token as soon as the import is over. Delete it in Airtable then.

- Comments take long, because Airtable gives them out record by record. You can leave them out.
- Automations come along switched off, if Airtable shows them to your token. Interfaces and forms stay behind.
- A text with several lines makes its field a long text. In a link, email or phone field the line breaks become spaces, and the report counts them.
- Airtable doesn't give out default values, the history of records, or who made a record if the table has no field for that. The report says so.
- What an automation did in steps that don't exist here stands in the report, without headers and without what looks like a key. Scripts come along with their code as it is, so look whether a key is in there.
- One import from Airtable for each person at a time.

## CSV files

Up to 50 files at once, each becomes a table. ShareTable guesses the encoding, the separator and the type of each column, and you can change all of it before you start. If the values of a column are the names of records in another file, a link is offered.

Days like 01/02/2026 and numbers like 52.520 can mean two things. If nothing in the column says which, you are asked, and nothing starts without an answer.

ShareTable takes a column for text if it isn't sure: numbers in groups such as 192.168.100.200 or 301 234 567 can be addresses or phone numbers. If they are amounts, choose “Number”.

Before the start you see if a quotation mark is missing in a file, with its line, or if some characters can't be read. The report says how many values of a column are not quite as they were, with a few examples: digits that a number can't keep, line breaks in text of one line, times that the clocks skip or show twice, choices that differ only in capitals.

Files that were sent wait for a day, or until the server is started again. Then you have to send them again, and what you had set for them is gone.

## Baserow

**This was only tested against an imitation of Baserow, never with a real server.** Compare the numbers of records and a few of them before you rely on it.

Enter the address of your server, and one of these:

| | Reads | Doesn't read |
|---|---|---|
| Email and password | Tables, fields, rows, files, views, and the addresses of people, so that they are matched with accounts here | Not possible with a second factor |
| Database token | Tables, fields, rows and files | Views, the name of the database, addresses of people |

ShareTable forgets the token or password as soon as the import is over.

- Never read: passwords in password fields, comments, the history, the trash, webhooks, roles, and what buttons do.
- Filters of views don't come along. The report has them, so that you can set them again.
- A view takes 10 fields to sort by and 3 to group by here. More than that, and colours of rows, are in the report.
- Numbers have about 17 digits here. If a field has longer ones, the report counts them and shows a few. Make such a field a text in Baserow before you move it.
- A formula without a counterpart here becomes text with its last results. The report has the original.
- **A server in your own network** has to be allowed first, by somebody who manages the settings of the installation: its name or address, and its port. The list is at the end of the settings.
- Files on another server than Baserow itself are only fetched if you agree to that server.

## A whole base as a ZIP file

Whoever may manage the access of a base and export it can download it as a ZIP file and bring it into another ShareTable: “Download as a ZIP file” in the menu of the base, with the attached files or without them. Whoever has the file can read everything in it. Inside are text files that other programs can read too. Secrets of scripts, links for forms, roles and tokens are not in it.

## Any other program

Write a parcel, or let an AI write one: [Writing a parcel](../writing-a-parcel.md).
