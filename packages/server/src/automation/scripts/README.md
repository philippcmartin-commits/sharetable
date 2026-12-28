# scripts

Runs the code of the step "run script" (decisions 003 and 016). Each script gets a process of its own, the runner from `packages/script-runner`. Here is everything around it: starting and ending processes, carrying out what a script asks for, and what is kept of it. Start at `service.ts`, then `script.ts`.

| File or folder | Job |
|---|---|
| `service.ts` | `Scripts`: the `ScriptRunner` of the engine. `run` for one script, `stop` when the server stops |
| `runners.ts` | `Runners`: one that waits ready, given up after five idle minutes, none used twice |
| `process.ts` | `RunnerProcess`: one child process; sends and reads lines |
| `lines.ts` | A stream of bytes taken apart into lines that have a longest length |
| `script.ts` | `runScript`: one script from its start to its end; reads what the runner sends, with limits for all of it |
| `calls.ts` | One call: checked, carried out, answered. Records go back in parts |
| `values.ts` | Values of a script as the data layer takes them |
| `console.ts` | The console, saved twice a second while the script runs |
| `outputs.ts` | Outputs, their size and their declared types |
| `secrets.ts` | `hiding`: replaces secrets in everything that is saved, with all the ways in which they are written |
| `search.ts` | Finds many texts in one pass, in a time that doesn't depend on what they look like |
| `words.ts` | Why a script ended, in sentences for people |
| `fetch` | `fetch` for scripts |

## How to use it

`src/app/wire.ts` makes one `Scripts` for the server, with the real runner and with `scriptAccess` for secrets and allowed addresses. Tests can give another `command`. Settings and exceptions are asked for with each script, so a change counts from the next one on.

## Rules

- **Nothing a runner sends is trusted.** Every message goes through `readMessage`, the inside of a call through `SCRIPT_ASKS`. A message that is none ends the runner. A call with a wrong inside is an error the script can catch.
- Runner and server talk over stdin and stdout, one JSON per line. Never use Node's own channel (`stdio: 'ipc'`): a line that is no JSON ends the server there, and one without an end fills its memory.
- `job.begin()` comes right before the code is sent. From then on the run is never repeated by itself, because nobody knows how far the script came.
- Waiting for the runner is what keeps the memory small: `await send(...)` for each part, and read no further line while one is worked on for long.
- Calls for records are carried out one after the other, in the order of the script. So it reads what it wrote, also without `await`. What it did not wait for is still carried out after its end, as long as there is time.
- Writes are those of `src/data/records`, with the gate of the automation. A write that is saved stays, whatever happens to the runner.
- Long work with records asks `turns`, which all runs share. Messages need no breaks of their own: others have a turn after each piece the pipe delivers.
- Hide secrets first and shorten afterwards. The other way round half a secret stays. Only the runner shortens before, and says where with `SCRIPT_CUT`.
- Nothing that is saved may depend on how much of a secret a text has in it: no hiding of parts, no limit that counts what was found. The text can come from somebody who guesses.

## Good to know

- **An output with a secret reaches later steps with the secret hidden**, as `[secret NAME]`, because outputs are saved before the next step reads them. A later script has to ask for the secret itself.
- Where the runner shortened a text, the server takes away as much as the longest form of a secret has, about twice its length or more. So the end of a very long line is missing if the step has secrets.
- A secret that is split over two messages, or changed by the script, is not found.
- An option is found by its ID or name. A name that doesn't exist is an error and never a new option. A `Date` for a field without a time becomes its day in UTC. Nothing else is guessed from a text.
- The priority of a runner goes down once it is ready, not before: on a busy computer it would take longer to start than anyone waits.
- Memory is limited by the runner. The server only hears that it was full: exit code `SCRIPT_EXIT_MEMORY`, or that of Node.

Tests: `packages/server/test/scripts`, most with a stand-in that can misbehave (`standIn.ts`), and `real.test.ts` with the real runner. Speed: `packages/server/test/scripts/measure.ts`.
