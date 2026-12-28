# 025 Languages

The app speaks English, German and French. Everybody chooses for themselves; at first it follows the browser.

**What is translated:** every screen, the messages of the server, notifications and emails, the help, the pages for signing in, forms by link, and "What's new" (from the version on in which languages come). **What isn't:** what people wrote themselves (names of tables, fields, options, records), the names of functions in formulas and scripts, the API with its error codes and messages, the audit log as a file, log files, commands on the server, and the documentation for developers.

**Whose language**
- Signed in: the choice in "Your account", kept with the account, so it is the same on every device.
- Not signed in, and forms by link: the choice on the page, else the browser. Whoever builds a form can fix one language for it.
- Emails: the language of whoever gets them. Unknown: the one that an admin set for the installation.

**Numbers and dates** follow the settings of the field where it has any; everything else (days in the calendar, "3 hours ago", lists, sorting of menus) follows the language. Input is read the way it is shown: "1.234" is a thousand for whoever reads German and 1.234 in English, so numbers in cells, their symbols and pasted text without other hints follow the language of the reader (`packages/web/src/fields/numerals.ts`). What programs read (API, exports, formulas, scripts, addresses of forms) has a point in every language.

**How it is built.** The English text stands in the code as before and is the key: `t('Make the link')`, with values as `t('{count} records', { count })` and forms for one and many. German and French lie in `packages/words`, one list per folder and language, and are loaded only when that language is used, so the first screen stays as small as it is. The language is loaded before anything else, and choosing another one loads the page again: so no part of the app has to follow a change, and a text can stand anywhere. A text without a translation is shown in English, never as a key. No package.

The app says its language with each request (`x-language`), and the server answers in it. That way no answer has to look different. An error keeps its text and values apart until it is sent, so the log, tests and programs have it in English. What runs by itself has no language, so what it leaves behind for people is stored as text and values, and told when somebody reads it. Programs send no language and keep reading what they read today.

**A check** fails when a text on a screen doesn't go through `t`, when a translation is missing or left over, or when its values don't match. So whoever adds a text adds three, and an AI is told which. Another language later is a folder of files and one line.

**Tone:** short and friendly in all three. German says "du", French "vous". One list of words per language keeps "record", "field", "view", "base" the same everywhere.

**Checked by machine and by reading:** every main way through the app also runs in German and French, with a look for texts that are cut off, because German is about a third longer. The translations are made by an AI and read by a second one; people who speak the language are asked to correct them, and `docs/known-limits.md` says so.
