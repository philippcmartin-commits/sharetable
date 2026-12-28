# words

The German and French texts of the app (decision 025). English stands in the code and is the key.

| Path | Content |
|---|---|
| `de/web/account.json` | Texts of `packages/web/src/account` in German. The same for every folder of `web`, `shared` and `server`, and in `fr` |
| `src` | What the app, the page of a form (`form-de.ts`, `form-fr.ts`, only what it can show; `web-de.ts`, `web-fr.ts`), the server (`server.ts`) and the setup (`setup.ts`) load. Written by a tool |
| `GLOSSARY.md` | The word for each thing, and the tone. Read it before translating |

## Saying something

`t`, `tCount`, `phrase`, `phraseCount` and `spoken` come from `@sharetable/shared` (`src/language/speech.ts`), `<Say>` from `packages/web/src/parts/Say.tsx`.

| In the code | For |
|---|---|
| `t('Save changes')` | A text |
| `t('Delete {name}?', { name })` | A text with values. Numbers are written the way the language does |
| `tCount(n, '{count} record', '{count} records')` | One and many. Languages have other rules for it than "is it 1" |
| `<Say text="Ask {who} or <help>read more</help>." who={…} help={(words) => …} />` | Links or bold words inside a sentence |
| `t('Open\|state')` | A word with two meanings. What comes after the line says which one, and nobody sees it |
| `list(names)` | "a, b and c" |
| `phrase(…)`, `phraseCount(…)`, then `spoken(kept)` | A text that is made here and shown by somebody else, later or in another language |
| `new AppError('conflict', 'This view is gone')`, with values `phrase('…', { … })` | An error of the server. It is translated when it is sent, and stays English for programs, the log and tests |
| `refusal(phrase('…', { … }))` | The same in a Zod schema, as the message of `refine` or in `addIssue`. Without values, `phrase('…')` is enough |
| `// no text` | On the line or above it: nobody reads this, or it is the same everywhere |

- **Whole sentences.** Never glue one together from pieces: other languages order them differently. A choice inside a sentence is two sentences.
- What people wrote themselves goes in as a value and is never translated.
- `new Intl.…(locale())` instead of `undefined` or `'en'`, and never `toLocaleString()`.
- In the browser `t` also works at the top of a file, because the language is loaded first and changing it loads the page again. In `server` and `shared` it doesn't: use `phrase` there.
- On the server, `t` speaks the language of whoever sent the request. What runs by itself speaks English, so what is **stored** is kept with `phrase` and told when it is read.

## After changing a text

1. `node tools/build/words.ts` puts the lists in order, takes out what nobody uses and prints what is missing.
2. Fill it in, in both languages.
3. `node tools/check-texts.ts`.

The topics of the help are files of their own: `packages/web/src/help/topics/<id>.md` in English and `topics/de/<id>.md`, `topics/fr/<id>.md`. The last line of a translation says which English text it was made from. When that one changes, `check-texts` names the files to look at. Make them fit, then `node tools/build/words.ts --help-seen <id>` writes the new line.

One and many in a list: `"{count} records": { "one": "{count} Datensatz", "other": "{count} Datensätze" }`.

Another language: a line in `languages.ts` (shared), in `TRANSLATED` (`tools/texts/lists.ts`) and in `state/language.ts` (web), a folder here, a column in the glossary, and the help: a folder in `help/topics`, a file in `help/texts` and a line in `help/topics.ts` (web).
