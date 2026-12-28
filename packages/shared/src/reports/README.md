# reports

The text of an error report that a person sends by mail (decision 033). The setup and the app in the browser use the same code. Nothing here sends anything.

| File | Job |
|---|---|
| `report.ts` | The whole text. What isn't in its type can't get into a report |
| `fault.ts` | An error, or what a log says about one: its kind, its code, its message, the places in the code |
| `harmless.ts` | A message without what came from a person, and which files may be named |
| `knownWords.ts` | The words, codes and kinds of errors that may stay |
| `browser.ts` | Name and number of the browser and the system, out of what a browser says about itself |
| `mail.ts` | Where reports go, and the link that opens a mail program |

- **Only what is known to be harmless gets in.** Never add a value because it looks harmless today: a title, a name, an address, an ID and a number out of a message stay out.
- A word is added to `knownWords.ts` only if an engine or our own code says it. A name that consists of nothing but such words, in small letters and without quotes ("no such table: value"), would stay. Nothing can tell it apart.
- The names of functions are left out, because some are made while the program runs. File, line and column say the same to whoever has the version.
- What the person writes in the window stays as it is. They read the whole report before it goes anywhere.
