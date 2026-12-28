# 033 Error reports

When something fails, the people who make ShareTable should hear of it. ShareTable promises that nothing leaves the computer by itself. Both hold only if a person sends the report, and has read it before.

## Who sends it

**The person does, with their own mail program.** ShareTable prepares a text, shows all of it, and has a link with `mailto:`. No request goes out, there is no server that collects reports, and nothing is counted. So whoever sends one shows their email address; the window says that first.

**A link and no command.** The browser hands `mailto:` to whatever the system has for mail: on Windows the program from the settings, on a Mac the one chosen in Mail, on Linux through `xdg-email` or `xdg-open`. So nothing had to be built for each system. Whether one opened can't be found out, so the address and "Copy the report" always stand beside it.

**A link is at most 2000 signs long** (`packages/shared/src/reports/mail.ts` has the sources). Windows ends first, and the browser may run on another system than ShareTable, so all get the same limit. What is longer is copied, and the mail says "paste the report here".

**The address is `bugs.email` in `package.json`.** Whoever builds a version of their own puts in theirs, or takes it out, and then there is no button anywhere. The app in the browser learns it with the session, in `installed.reportsTo`. That part is empty for people with only an interface, so they get no button without anybody asking who they are. A form or a page by link never asks.

**An admin can switch it off** (`errorReports`, on at first). The window of the setup and the ShareTable app don't ask that setting: they speak with whoever runs the computer, often when no server answers.

## What gets in

**What is known to be harmless, and nothing else.** A list of bad words always lacks one. So it is the other way round:

- The report is a type with few parts. What has no place in it can't get in.
- The **screen** has a name from the code. No address, no ID, nothing from behind "#".
- Of a **stack** only files of the program stay, with line and column. The folder before them is gone, on every system and wherever a home lies. Names of functions are left out as well: an object from a table can give a function its name.
- An **error message** first loses what stands in quotes, email addresses and everything from the start of a path to the end of the line. Then each word stays only if it is in `knownWords.ts`, a list of words of the engine, SQLite and our own messages. Everything else becomes "…". So a forgotten case makes a report worse and not dangerous.
- What the **server** says about a request is left out whole, except for its code. It is written for the person, with the names of their things.
- An account or a computer can be called like a known word, "data" for example. The setup knows both names and takes them out as well. A page in a browser can't know them.
- Of the **logs** only errors are read, the last five of each, with time and error. IDs, routes and names of jobs beside them stay out.
- What the **person writes** stays as it is. It is theirs.

The price: a report often says `Cannot read properties of undefined (reading …`. With the version, the place in the code says the rest.

The report is in English, whatever language the person has, because that is what those who read it have in common.

## Not built

- Sending without a mail program, attachments, pictures of the screen.
- Asking for a report by itself after a crash.
