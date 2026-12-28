# translate

Makes one script and one style sheet from the files of an extension. Start at `translate.ts`. It never runs the code: it is read, rewritten and, to find mistakes, compiled by V8 without being called.

| File | Content |
|---|---|
| `translate.ts` | `translate()`: starts the thread and ends it when it takes too long or too much memory. Never fails because of what is in the files |
| `thread.ts` | What runs in the thread |
| `work.ts` | All steps in order, without a thread |
| `problems.ts` | A mistake with file and line |
| `manifest.ts` | Reads `extension.json` |
| `script.ts` | TypeScript and JSX to JavaScript (sucrase), and the check by V8 |
| `imports.ts` | Finds what a file asks for, and which file that is |
| `sucrase.d.ts` | Types for two parts of sucrase |
| `link.ts` | Puts all files into one script |
| `styles.ts` | Tailwind, and what is refused there |
| `classNames.ts` | Finds what could be a class in the code |

- The code can hold anything, so every step has to be safe with hostile text, but not fast with it: the thread ends it.
- The lines of a file stay as they are in the script. That is how the frame can say in which file and line an error was (`link.ts`).
- Refusing `@plugin`, `@config` or `url(http…)` is a hint for the author. What keeps an extension from the network is the policy of the frame (`../framePage.ts`), not a search in its text.
