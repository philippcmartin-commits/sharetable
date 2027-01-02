# accounts

Who someone is and whether they may come in: sign-in, sessions, second factor, invites, users, groups, tokens, settings, audit log. No HTTP and no SQL here. Other folders import from `index.ts`. To read, start at `context.ts`, then `signIn.ts` and `sessions.ts`.

| File | Job |
|---|---|
| `context.ts` | `Accounts` (database, access service, hasher, key, clock), `Caller` and `Own` |
| `setup.ts` | One-time code and the first admin |
| `signIn.ts` | Sign in, enter the password again |
| `sessions.ts` | Open, resolve, look at (without counting as use), renew and end sessions; CSRF; the 10 minutes after entering the password; `endAccess` |
| `ways.ts` | Whether a password still lets somebody in, who may set a new one by mail, and what goes with a new one. The other way, through a provider, is in `../sso` |
| `viewAs.ts` | Start and stop "view as this user", also as somebody who doesn't have the interface yet |
| `secondFactor.ts` | Authenticator app and recovery codes |
| `totp.ts` | RFC 6238 |
| `passwords.ts` | Change and reset, also from the server machine |
| `forgotten.ts` | Somebody has forgotten their password: how often, and what the mail can offer |
| `mailedLinks.ts` | The secret of its own that a link gets for its mail |
| `passwordHash.ts` | Argon2id |
| `passwordRules.ts` | Refuses short and common passwords |
| `commonWords.ts` | The words and keyboard runs for it |
| `invites.ts` | Create, look at and accept |
| `readyMade.ts` | Accounts that were set up for somebody, who then only chooses a password |
| `takenInvites.ts` | An invite for somebody who has an account by now |
| `sharing.ts` | Sharing an interface: with somebody who has an account, or by an invite, and the group of a client with its limits. All in one transaction |
| `language.ts` | The language somebody chose, and the one to write to them in |
| `users.ts` | List, rename, suspend, restore (also from the server machine), remove |
| `groups.ts` | Groups and members |
| `tokens.ts` | API tokens: make, change, remove, resolve |
| `tokenReach.ts` | What a token may hold, what in a change is more than before, and the names of its tables |
| `importAddresses.ts` | Servers in the own network that an import may read |
| `ai.ts` | Programs with an AI: settings, instructions of a base, who was connected |
| `permissions.ts` | Checks before a change: permission and `exceeds`. The last holders are kept by `context.keepHolders` |
| `limits.ts` | Growing waits for guessing, and counting by the hour |
| `formLinks.ts` | Forms by link: the signed moment of opening, and how much may come in per hour |
| `viewLinks.ts` | Links to look at an interface: the password and what somebody gets for it, and signed addresses of files |
| `lookPictures.ts` | Signed addresses of the pictures of a look, for strangers with a link |
| `moments.ts` | How long a signed address is good |
| `addresses.ts` | One key per address and per IPv6 network, for everything that counts |
| `settings.ts` | Settings of the installation |
| `audit.ts` | Write and read the audit log |
| `secrets.ts` | Random secrets, their hash, comparing |
| `encryption.ts` | AES-256-GCM, with the key file of the data folder. Also for the password of the mail server |
| `keyCheck.ts` | How the key of a database is recognised |
| `cleanUp.ts` | Deletes what has expired |

## Rules

- `resolveSession` gives an `actor` only for a full session. With `kind: 'totpSetup'` the person has to set up a second factor first; allowed are `sessionInfo`, `confirmPassword`, `startTotp`, `finishTotp` and `signOut`.
- Every change runs in `recorded`: check, change and audit entry are one transaction, and a failure is written too. The HTTP layer notices that and writes none of its own (`handlers/watched.ts`).
- These functions check permissions, but neither the 10 minutes nor the CSRF token. The HTTP layer does, with `confirmed` and `csrfMatches`.
- An empty password hash means that the person has no password. Nothing opens it.
- After waiting for a password hash, read the session, user or link again inside the transaction. It may be gone.
- A try is counted before it is checked (`brake`), and taken back when it was right (`release`, `succeeded`).
- Requests are counted in memory by `http/limits.ts`, also those of the public routes here. The counters in `limits.ts` are in the database: for guessing, and for what may happen so often in an hour.
- `writeAudit` keeps at most 60 failures per person and hour (strangers: per address or IPv6 network), then one entry `moreFailures`. What was done always gets its entry.
- `requireWithin` gets all changes of an operation at once.
- `RightsChange` of kind `membership` gets the complete list of groups after the change.
- A new secret gets its kind in `secrets.ts`, so the audit log recognises it.

## How the slow-down keeps nobody out for good

Unknown browsers are counted in four ways:

| Counted | Free tries | Longest wait |
|---|---|---|
| Account at one address | 5 | 15 minutes |
| Address | 20 | 15 minutes |
| IPv6 network (/64) | 200 | 1 minute |
| Account | 20 | 1 minute |

- Strangers can keep the account counter full. So it doesn't hold back an address that has free tries left: whoever has fewer than 5 failures for this account at this address within a day gets in with the right password, which also gives the 5 back. After that the address shares the wait of the account, and that can last as long as the strangers go on. A browser that has signed in before never gets there.
- An attacker gets this out of it: 5 guesses per IPv4 address, 200 per IPv6 network and then one per minute and network, and one per minute for all addresses that have used up theirs. Ten thousand rented addresses make about 50,000 guesses a day for one account. Against 12 signs or more that are on no common list that is nothing; it does not help someone whose password is known from elsewhere. That is what the second factor is for.
- One network can hold many people, or one attacker with endless addresses. That is why it has its own counter with short waits.
- A browser that has signed in before has its own counter and ignores these four.
- Signing in after a reset link starts with empty counters. The counter for wrong codes of the authenticator app stays: someone who has the link must not get new guesses with it.
- Addresses come from the connection. The server does its own TLS and stands behind no proxy, so `trustProxy` stays off in `http/server.ts`. Behind a proxy everyone would have the same address, and with `trustProxy` on, anyone could invent one.

## What someone who got in could leave behind

`endAccess` removes everything that opens this account or another one later: sessions, API tokens, known browsers, reset links for the account, and the invites and reset links its owner made. It runs with a reset by link or code, when suspending and when removing. `changePassword` always ends the other sessions, drops reset links for the account and gives the session a new secret; the rest only goes with `removeAccess`, because scripts need their tokens.

What stays, and who can undo it:

| Left behind | Why it stays |
|---|---|
| An authenticator app the intruder set up | Useless without the new password, but shuts the person out until someone removes it (`removeSecondFactor`, or the command on the server machine). Removing it with a reset would let whoever has the link skip the second factor |
| Roles, groups, rules and accounts given to an accomplice | Taking them back could shut others out. They are in the audit log under the name of the person |

The access service stops a token in every base where its owner no longer has `token.create`. If a second factor is required for everyone, `resolveToken` refuses the tokens of a person who has none.
