# sso

Signing in with the account of another provider: Microsoft Entra, Google, Okta, Keycloak, Authentik and others that speak OpenID Connect. Why it is like this stands in `docs/decisions/027-sign-in-through-a-provider.md`. To read, start at `starts.ts`, then `finish.ts` and `whose.ts`.

| File | What it does |
|---|---|
| `context.ts` | `Sso`, and the client secret, which only opens for the provider it was entered for |
| `starts.ts` | Somebody goes to a provider and comes back: `offer`, `startSignIn`, `startInvite`, `startOwn`, `comeBack` |
| `finish.ts` | Does what was begun: sign in, accept an invite, connect an account, show once more who one is |
| `whose.ts` | Whose account it is: by the number of the person, or by an address if an admin wanted that |
| `ties.ts` | "Your account": what is connected, and disconnecting it |
| `providers.ts` | For admins: providers and rules, and who must not lose their only way in |
| `provider/` | Speaks with a provider and checks what it says. Knows nothing of accounts |

What the rest of the program has to know of it is in `../accounts/ways.ts`: whether a password still lets somebody in.

## Rules

- **Only the provider and its number for the person say whose account it is.** An address is shown, and used once at most.
- The return (`comeBack`) proves who it is and changes nothing. `finish` decides, in one transaction and with the rights of that moment. It is asked by the app itself, so the session cookie is there and the origin is checked.
- Nothing in the database could finish what somebody began: `state`, `nonce` and the secret of PKCE follow from the cookie of the browser, and only hashes are stored.
- Whoever isn't let in gets the same text, whatever the reason. The reason is in the audit log.
- Every change of a provider counts up its `revision`. Whoever is on the way then has to begin again.
- A session that began with a provider starts without the 10 minutes after a password.
- Problems are written down as a word (`token: nonce`), never with what the provider sent.
