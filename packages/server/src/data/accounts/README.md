# accounts

The tables behind `src/accounts`: who may sign in, with what, and what happened. No rights are checked here. Start at `store.ts`.

| File | Job |
|---|---|
| `store.ts` | `accountData(db)`: all parts below plus `transaction` |
| `users.ts` | People, their status and password hash |
| `secondFactor.ts` | Authenticator app and recovery codes |
| `sessions.ts` | Sessions, including an authenticator app being set up and "view as this user" |
| `devices.ts` | Browsers that have signed in before |
| `links.ts` | Invites and reset links |
| `groups.ts` | Groups and members |
| `holders.ts` | Installation permissions of the first admin; grants and rules of someone who leaves |
| `installation.ts` | Setup code and settings |
| `limits.ts` | Counters for the slow-down |
| `tokens.ts` | API tokens, their bases and what of them can be changed later |
| `chosenTables.ts` | Single tables of a token and its rights there. `data/access` reads them with it too |
| `ssoProviders.ts` | Providers people sign in with |
| `ssoTies.ts` | Which account of a provider belongs to whom |
| `ssoStarts.ts` | Who is on the way to a provider and back |
| `ai.ts` | Which tokens an AI has used, and instructions of bases |
| `audit.ts` | Audit log |
| `network.ts` | Who reaches the server, and the authority for its certificates |
| `keyCheck.ts` | How a data folder recognises its key |

Rules: secrets arrive here as hashes or encrypted. "Only once" is one `UPDATE ... WHERE used_at IS NULL` that reports whether it changed a row, never a read followed by a write. Times come from the caller.
