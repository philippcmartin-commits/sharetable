# sso/provider

Speaks OpenID Connect with a provider and checks what it says (decision 027). Knows nothing of accounts, and never keeps a code or a token. All requests go through the guard in `../../outgoing/`.

| File | What it does |
|---|---|
| `client.ts` | `ProviderClient`: where the browser goes, and who came back. Remembers metadata and keys for an hour |
| `ask.ts` | One request: HTTPS only, no redirects, with limits for time and size |
| `metadata.ts` | What a provider says about itself. It has to name the entered issuer exactly |
| `keys.ts` | Which key may have signed. Only RS256, PS256, ES256 and EdDSA |
| `idToken.ts` | Every check of an ID token |
| `problem.ts` | Why something was refused, without a word of what the provider sent |
