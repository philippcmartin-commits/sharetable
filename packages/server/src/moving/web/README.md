# web

Reading other servers over HTTP, for whoever writes a parcel from another program (decision 018). It knows none of these programs. Start at `client.ts`.

| File | Job |
|---|---|
| `client.ts` | `WebClient`, one for each move: `json` for one answer, `save` for a file |
| `turns.ts` | How many requests a second, pauses, and the clock that tests replace |
| `trouble.ts` | Which errors are worth another try, and what the others mean |
| `problem.ts` | `WebProblem`, the one error that comes out |
| `events.ts` | Answers that come as an event stream |

## Rules

- **Only hosts on the list**, compared with their port. Every address goes through the checks in `src/outgoing`: the name is looked up once, all its addresses have to be public, and exactly the checked one is connected to. `allowed` holds exceptions in the own network, and only those may do without https.
- `login` is sent to its own hosts only, so never to a host that hands out files.
- `json` follows no redirect. `save` does, up to five, and each goes through all checks again.
- **Tried again:** no connection, a connection that breaks off, 408, 425, 429 and everything from 500, for `patienceSeconds` in all, with longer and longer waits. If the server says how long to wait, that counts, and everybody waits. An answer that can't be read gets four tries. All other statuses are answers (`json`) or a `WebProblem` (`save`).
- One request is one answer in memory, at most `answerBytes`, and nested at most as deep as a parcel. Files go to the disk in pieces.
- `signal` ends everything at once with its own reason. For a move that is `progress.signal`, so the `MoveEnded` comes out.
- An error names the host and nothing else: no path, no header, no part of an answer.
