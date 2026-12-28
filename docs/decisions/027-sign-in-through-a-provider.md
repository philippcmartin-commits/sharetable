# 027 Signing in with the account of another provider

People of a company often have one account for everything, at Microsoft, Google, Okta, Keycloak or Authentik. An admin can connect such a provider, up to five, and its people sign in to ShareTable with it. The standard is **OpenID Connect** (authorization code with PKCE). It needs no new package: Node checks the signatures itself. Nothing leaves this server unless an admin connects a provider.

Not part of it, and on the [roadmap](../../ROADMAP.md): SAML, taking over groups, removing people automatically when the provider does (SCIM, back-channel logout).

What changed while it was built stands at the end, with the reasons. The code is in `packages/server/src/sso`; its README says what is where. The guide for connecting one is [for developers](../developers/sso.md).

## Whose account is it

The only lasting tie is **provider and `sub`**, the number the provider has for a person. An email address is none: addresses are given to somebody else, and some providers let people write any address there. An account here gets its tie in one of three ways:

| Way | When |
|---|---|
| By oneself | Signed in, in "Your account", after showing who one is. Always possible |
| By an invite | Whoever opens an invite can accept it with the provider. The invite is the permission, so the address may differ |
| By the address | Only if an admin switched it on for this provider and named the domains. Then a confirmed address that belongs to one of them finds the account that has it, or makes a new one **without any rights** if that is switched on, too |

**By the address** has the most rules, because the provider decides there who somebody is here:

- A confirmed address is `email_verified: true`, as a truth value and not as a text. Microsoft Entra says it as `xms_edov`, if the app was told to send that. Some providers never say it. For them an admin can say that the provider confirms every address, and the screen says what that means: whoever may write addresses at the provider can become somebody else here.
- The domain has to be the same. One below it is another one. Addresses with letters outside of ASCII are refused, because some of them look the same or become the same in small letters.
- It never reaches an Owner, or somebody with `users.manage`, `settings.manage` or, through a role or a group, `access.manage`: they connect it themselves.
- An account that is connected with this provider already isn't found by another number: then the provider has given the address to somebody else.
- The address of somebody who was removed here makes no new account. They need an invite.
- If an invite for this address is open, the new account takes it, but only if the provider itself says that the address is confirmed (032).
- Switching it on, or widening it, needs `users.manage` besides `settings.manage`: it decides who gets into which account.

One person can have several ties, and a tie belongs to one account. Suspended and removed people can't come in this way either. Whoever isn't let in reads one and the same text; the reason is in the audit log.

A new password through a link from an admin, ending all access, and being suspended also take away the ties that somebody made themselves: whoever had got into the account may have connected one of their own. Those by invite or address stay. If a tie is the only way in, it stays too.

## Without a password

An account that was made through a provider has no password. Where ShareTable asks for the password before something sensitive, everybody with a tie can sign in at the provider again instead (`prompt=login`, `max_age=0`, and `claims`, which Google wants), and `auth_time` has to be from after the question. A provider that doesn't send `auth_time` can't be used for this, and the person is told to set a password with a link from an admin. So a session that began with a provider doesn't start with the ten minutes after a password.

The last way in can't be taken away: neither the last tie without a password that counts, nor a provider that is the only way of somebody who manages users, settings, or owns something. The same goes for another `issuer`, which ends all ties of a provider, because its numbers mean other people then.

An admin can require the provider for everybody ("Nobody signs in with a password"). Owners and people with `settings.manage` keep their password as the emergency door, and the screen names them. It can only be switched on when a provider is connected, somebody with `settings.manage` has a password, and nobody who manages users would be shut out. Sessions that are open stay, API tokens too, and a password still shows who one is in a session. The command on the server that makes a code for a new password works always; for somebody who isn't one of the two groups the new password only counts again when passwords are allowed.

**The second factor** of ShareTable is asked for after the provider as after a password, unless the admin says that this provider checks one itself. Then such a session is also enough where a second factor is required of everybody.

## The way through

1. "Sign in with …" asks the server for a start. It lasts 10 minutes, counts once, and belongs to this browser through a cookie of its own (`HttpOnly`, `SameSite=Lax`; with HTTPS `Secure` and named `__Host-sso`). `state`, `nonce` and the PKCE secret are derived from that cookie, so the database only has hashes and nothing with which somebody could finish what another one began. What the person wants (sign in, tie, confirm, accept an invite) is kept there and never in the address.
2. The provider sends the browser back to `/api/v1/sso/return`. The cookie of a session is `SameSite=Strict` and doesn't come along.
3. The server fetches the token directly from the provider and checks the ID token: signature with a key of the provider (only RS256, PS256, ES256, EdDSA; never `none` or a shared key), `iss` exactly, `aud`, `azp`, `exp`, `iat`, `nonce`. The answer must name the same provider as the start (`iss`, RFC 9207), if the provider says that it sends it. The browser is then led to the page `/sso`, whatever came of it.
4. That page, on this address, asks to finish. This request brings the cookie of the start and that of the session, and its `Origin` is checked. Only now is decided whose account it is, with the people, rights and providers of this moment. So there is no session through a link that somebody else made (login CSRF): without the cookie of step 1 nothing happens. Connecting an account and showing who one is only count for the session that asked.

If the provider was changed in between, before step 3 or before step 4, the start is worth nothing.

The address of the return is a setting (the address of the server as people type it) and never comes from the request. Whoever opens ShareTable at another address is told where it works. Without HTTPS it works on `localhost` only. No token of the provider is stored; of the ID token only `sub` and the address stay, and of the start nothing after it was used.

## Requests to the provider

They go through the same guard as `fetch` in scripts: address checked after resolving, no redirects, HTTPS, limits for time and size. A provider in the own network (Keycloak) needs an exception that an admin enters with the provider, after their password, for exactly the name and port of the `issuer`. The metadata must name the entered `issuer` and all its addresses must be HTTPS. Keys are kept for an hour, and asked again at most once a minute if an unknown one appears, so that nobody can make the server ask all the time.

The secret of the client is stored encrypted like that of the mail server and never shown again. Another `issuer`, client or network needs it again, so that nobody can send it elsewhere. It is also bound to them when it is encrypted: changed in the database, it doesn't open any more. After a restore without the key of the original it has to be entered again.

## Who may do what

Connecting a provider needs `settings.manage` and the password. The audit log has each sign-in with its provider, each new and removed tie, and every change of a provider. API tokens and connected AI programs don't change: they belong to the account.

When somebody is locked out at the provider, their session here lives until it ends by itself. Whoever needs them out at once suspends the account here. The help says so.

## What is tested, and what isn't

Against an invented provider on this computer, which can also lie: wrong signature, wrong `iss`, `aud`, `nonce`, expired, unsigned, a key that changes, a slow or huge answer, a redirect into the own network (`packages/server/test/sso`), and in a real browser (`tools/browser/flows/sso.ts`). Real providers need an account there, so the guide says step by step how to connect them and which ones were tried by a person. Until then: none.

## Corrected while building

| First | Now | Why |
|---|---|---|
| Cookie of the start only for the path of the return | `__Host-sso` for the whole address, one start for each browser | Only a name with `__Host-` can't be planted by another server of the same domain, and it needs the path `/`. With a planted one, somebody would end up in an account of the attacker |
| `state`, `nonce` and the PKCE secret kept on the server | Derived from the cookie, only hashes stored | A copy of the database, or a backup, is worth nothing |
| By the address never for `users.manage`, `settings.manage`, Owners | Also not for `access.manage` | Whoever gives access to a base can give it to themselves |
| Connecting needs `settings.manage` | Finding people by their address also needs `users.manage` | Otherwise an admin of the settings could open the account of any ordinary person |
| Nothing said about a provider that changes meanwhile, a tie after a stolen account, an address of somebody removed | See above | The stricter way each time |
| Signing in again only without a password | For everybody with a tie | It proves more than a password that a browser fills in |

Since 2026-12-27 saying that a provider checks a second factor needs `users.manage`, too: it switches off our own one for everybody who is connected there, Owners included.
