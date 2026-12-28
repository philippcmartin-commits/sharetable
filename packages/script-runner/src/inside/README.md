# inside

Our functions, as they run in the isolate. Start at `main.ts`.

There are two worlds (V8 contexts) in the isolate: ours, where these files run, and the script's. A script can't get at ours, and `freezeOwnWorld` freezes what V8 put there. So in here code is ordinary TypeScript, as long as these rules are kept:

- Whatever a script can touch goes through `guardClass`, `publicClass`, `publicObject` or `guarded` in `world/boundary.ts`. They turn our lists, objects, promises and errors into those of the script's world, and give errors the line of the script that called.
- A value that comes from a script is never checked with `instanceof` but with `world/kinds.ts`, and its lists are read with `entriesOf`. The same goes for objects of our own classes that come back from it: ask for a private member (`#url in value`), and never use their public ones, because the script can put its own over them.
- A function of the script is called with `world.call`, never directly or with `Reflect.apply`: a Proxy would see a list of our world.
- Members of a class are visible to scripts. What only our code may use is no member: see `headerPairs` in `web/headers.ts`.
- Only what V8 has is there: no `Buffer`, no `process`, no `URL` of Node. The types don't know that, the tests do.
- Imports from `packages/shared` only as types, because the runner can't read those files.
- A new function needs an entry in `src/reference.ts`; a test compares.

| File | Job |
|---|---|
| `main.ts` | Puts everything into the script's world, and is what the process calls |
| `host.ts` | What the process around offers |
| `calls.ts` | Calls to the server: order, how many at once, parts and answers |
| `step.ts` | `input` and `output` |
| `console.ts` | `console`, and how much may be written |
| `show.ts` | Any value as a text that people can read |
| `timers.ts` | `setTimeout` and the like |
| `json.ts` | A value of the script as data to send, or an error if JSON can't hold it |
| `names.ts` | Finding by name or ID, and similar names for errors |
| `missing.ts` | What is left out on purpose, and why |
| `problems.ts` | What a script threw, for the server |
| `position.ts` | Line and column out of an error. Also used outside |
| `model` | `base` and all it leads to |
| `web` | `fetch`, `URL` and other functions known from the browser |
| `world` | The border between the two worlds |
