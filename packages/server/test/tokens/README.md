# Tokens for chosen tables

Decision 026 through a whole server: what a program with such a token gets, and every way around it. How the rights are cut is in `../access/tokenTables.test.ts`, making and changing tokens in `../accounts/tokenTables.test.ts`, and every route in `../everyRoute`.

| File | Contains |
|---|---|
| `two.ts` | A base with two linked tables. The names and values of the one that isn't chosen all say "Closed" |
| `around.test.ts` | Everything a token can read, everything it can ask with (filter, sort, match, link, formula, field), and rights taken from the person |
| `onlyAdd.test.ts` | Adding without reading: the answer, the refusals, the same request twice |
| `parts.test.ts` | Files, comments, and tables that a sync keeps |
| `mixed.test.ts` | Tokens with different rights in several tables and bases, the trash, cursors and repeated requests |
| `copiedFiles.test.ts` | Duplicating a field with files, with and without the right for files |
| `owner.test.ts` | An owner who has everything through a group, or is suspended, and several changes of one token at once |
| `later.test.ts` | Making a token smaller, and larger with the password again |
| `dependencies.test.ts` | "Show dependencies" of a field that is used in both tables |
| `ai.test.ts` | The tools an AI is offered, what it reads, and what the admin sees |
