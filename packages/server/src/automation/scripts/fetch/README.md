# fetch

`fetch` for scripts, carried out by the server (decision 016). The danger is a script that uses the server to reach this computer or the local network, so everything goes through `../../../outgoing`, which says where a request may go. Start at `fetch.ts`.

| File | Job |
|---|---|
| `fetch.ts` | `fetcher`: the function for one script. Counts, limits the time, follows redirects, puts errors into words |
| `headers.ts` | Which headers a script can set, and which don't go to another server |
| `ownFiles.ts` | Files in records of this server, read from the disk |
| `failure.ts` | `FetchFailure`: what the script gets as an error |

## Rules

- Each redirect goes the same way from the start. A redirect never leads to a file on the disk.
- What the server says about an error never has more than the host, a code and what to do.
- `resolve` and `ca` are for tests. Tests make no request to the internet: they use servers on 127.0.0.1 that are on the list of exceptions.
