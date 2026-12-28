# http

Fastify server for the routes in `packages/shared/src/api`. Start at `server.ts`.

| File | Job |
|---|---|
| `server.ts` | Builds the server and runs the handlers |
| `pipeline.ts` | The checks every request passes, in a fixed order |
| `arrival.ts` | How long a request may take to arrive |
| `requestAudit.ts` | The entry in the audit log, saved with the change |
| `requestLog.ts` | Lines in the log, with a limit per minute |
| `door.ts` | The page of an interface that a request names, and the guard through it |
| `params.ts` | IDs in the path: right kind, table and interface belong to the base, page belongs to the interface |
| `security.ts` | Headers, cookie name, allowed host names, origin |
| `language.ts` | Which language a request asks for. `../language` speaks it |
| `limits.ts` | Requests per minute, per address, IPv6 network, person and token |
| `live.ts` | The door to live updates: who may open a WebSocket. What is sent is decided in `../live` |
| `throughAi.ts` | Marks requests that `../mcp` sends on behalf of an AI |
| `answers.ts` | Answers with a file or a cookie |
| `appFiles.ts` | The app in the browser, read into memory at the start |
| `joinCertificate.ts` | The certificate of the authority for a computer that joins, only at the door with an own certificate |
| `extensionFrame.ts` | The empty page in which the browser runs an extension, with headers of its own (decision 021) |
| `errors.ts` | What a client learns about an error |
| `ports.ts` | What this layer needs from the parts below |

Rules: a route exists only through `ROUTES`. A handler contains no access logic that belongs to the data layer. Nothing from a request body goes to the log.

- In `onRequest`, before the body is read: count, who is it, may they. So nobody who is turned away makes the server read much. In the handler, when the body is there, who and may once more, because that can take minutes.
- A body has 8 KB at most on public routes and 64 KB on others. A route that needs more says so with `takes`, also a public one: sending a form by link.
- A file for a form by link comes with the secret in the header `x-form-secret`, never in the address.
- Node's own limit for a whole request is off, because uploads may take long. `arrival.ts` has 120 seconds for everything else, and for files a least speed of 10 kB per second, looked at once a minute.
- **A change and its entry are one transaction.** The entry goes along in the first transaction of a handler (`ports.together`, `../db/together.ts`), so a route can't forget it. For that a handler calls `note` before or inside the transaction, and changes nothing outside of one. `test/everyRoute` lets the entry fail on every route and compares.
- The log takes 60 lines a minute from strangers, 120 from each person and 20 errors. The rest is counted, by status, in one line per minute.
- A route takes `page`, `item` and `draft` in its query only with `doors: true` (decision 017). Then the guard, the gate, the audit entry and everything kept between two requests go by that page. Every other route refuses them, and so does every token. The body of a route never names a door.
- An ID from the path is written to the audit log only after `checkParams` has accepted it.
- A request that a stranger sends to a public route gets an audit entry only if it reached the handler.
- A guard with `grants` also lets in who has `access.manage` on the workspace above (`canGrant`). One with `or` also lets in who has that permission of the installation, whatever they have in the scope; its handler has to look whether the thing exists.
