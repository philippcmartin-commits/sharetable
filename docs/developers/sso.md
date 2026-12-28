# Signing in with a provider

How an admin connects Microsoft Entra, Google, Okta, Keycloak or Authentik, so that people sign in to ShareTable with the account they have there. Why it works like this: [decision 027](../decisions/027-sign-in-through-a-provider.md).

> **Nobody has tried a real provider yet.** ShareTable was tested with an invented one. What stands below about the tokens of Microsoft, Google and Authentik was compared with their documentation on 2026-12-27; the ways through their menus, and all about Okta and Keycloak, are from memory. Names of menus change. If you connect one, write down here which one, and what was different.

## Before you begin

1. **The address.** ShareTable needs one that begins with `https://` ([on a server](../guides/on-a-server.md), [other devices](../guides/other-devices.md)), or `http://localhost:4300` for trying it on one computer. The provider doesn't have to reach it, only the browsers of your people.
2. **A password of an admin that works.** Keep it. It is the way in on the day when the provider doesn't work.
3. In ShareTable: **Users and settings**, **Signing in**. Save the address. Below it stands the **address for the way back**, for example `https://tables.example.com/api/v1/sso/return`. The provider needs exactly this one.

At every provider you then make an entry for a **web application** with a secret, and get three things: the **issuer**, the **client ID** and the **client secret**. Enter them with **Connect a provider**. ShareTable asks the provider at once who it is. It can't check the secret this way; that shows at the first sign-in.

Try it with your own account first: **Your account**, **Connect …**.

## Microsoft Entra

1. In the Entra admin center: **App registrations**, **New registration**. Accounts "in this organizational directory only". Redirect URI: type **Web**, the address for the way back.
2. **Overview** shows the *Application (client) ID* and the *Directory (tenant) ID*.
3. **Certificates & secrets**, **New client secret**. Copy the *value*, not the ID. It ends after some time; note the day.
4. Issuer: `https://login.microsoftonline.com/<tenant ID>/v2.0`

The addresses with `common` or `organizations` in place of the tenant ID don't work: the issuer in the token is another one then, and ShareTable refuses it.

- Under **Token configuration** add the optional claims `email`, `auth_time` and `xms_edov` for the ID token. The last one ([Microsoft's list](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims-reference)) says whether the domain of the address belongs to your organization. If the list in the menu doesn't offer it, enter it in the manifest of the app.
- With `xms_edov`, leave "All addresses there are confirmed" off. Without it Entra doesn't say, and the tick is only right if nobody but your admins can enter addresses, also for guests.
- The number of a person (`sub`) belongs to this one registration. With a new registration, so with another client ID, everybody has to connect again.

## Google

1. In the Google Cloud console: **APIs & Services**, **OAuth consent screen**. For Google Workspace choose **Internal**.
2. **Credentials**, **Create credentials**, **OAuth client ID**, type **Web application**. Authorized redirect URI: the address for the way back.
3. Issuer: `https://accounts.google.com`

Anybody with a Google account can get as far as ShareTable if the app isn't internal. They only get in with an account here, so be careful with "Make an account for whoever has none", and name only domains that are yours. 

People who come with Google also need a password for sensitive things, from a link of an admin: to show once more who one is, the provider has to ask again and say when it did. Google [has no way to ask for that](https://developers.google.com/identity/openid-connect/openid-connect) (`prompt=login` isn't in its list), and only says when somebody signed in if that was switched on in the settings of the app.

## Okta

1. **Applications**, **Create App Integration**, **OIDC**, **Web Application**. Grant type: Authorization Code. Sign-in redirect URI: the address for the way back. Assign the people or groups who may use it.
2. Client ID and secret are on the page of the application.
3. Issuer: `https://<your company>.okta.com`, or that of your own authorization server, for example `https://<your company>.okta.com/oauth2/default`. **Security**, **API** shows it.

## Keycloak

1. In your realm: **Clients**, **Create client**, type OpenID Connect. Switch **Client authentication** on, and leave only **Standard flow**.
2. Valid redirect URI: the address for the way back. No `*`.
3. The secret is on the tab **Credentials**.
4. Issuer: `https://<your server>/realms/<realm>`

Tick **It runs in my own network** if its address is a private one. Whether an address is confirmed comes from **Email verified** at the person. If people may change their address themselves, also switch on **Verify email** in the realm.

## Authentik

1. **Applications**, **Create with provider**, **OAuth2/OpenID**. Client type **Confidential**. Redirect URI, **strict**: the address for the way back. Choose a signing key; without one the tokens are signed with the shared secret, and ShareTable refuses that.
2. Issuer: `https://<your server>/application/o/<name of the application>/`, with the slash at the end.

Up to version 2025.8 Authentik says of every address that it is confirmed, whether that is true or not; since 2025.10 of none, until you [set it up there](https://docs.goauthentik.io/add-secure-apps/providers/oauth2/). Don't choose an encryption key: ShareTable doesn't read encrypted tokens.

## A server with its own certificate

ShareTable only trusts certificates that Node trusts. For an authority of your own, start it with `NODE_EXTRA_CA_CERTS=/path/to/ca.pem`. There is no switch to turn the check off.

## When it doesn't work

People only see that it didn't work. The reason is in the **Audit log**, at the failed sign-in, and in `logs/server.log` if ShareTable couldn't talk to the provider.

| Reason | What it means |
|---|---|
| `notConnected` | Nobody here has connected this account. An invite, or **Your account** |
| `addressNotConfirmed`, `otherDomain` | The provider doesn't confirm the address, or its domain isn't one of those you named |
| `hasToConnect` | Somebody who manages users, settings or access, or owns something. They connect it themselves |
| `addressOfAnother` | The account with this address is connected with somebody else at the provider |
| `removed`, `suspended` | So is the account here |
| `secondFactor` | The code of ShareTable's own second factor was wrong |
| `code` | The provider gave no token: the secret is wrong or over, or the address for the way back differs |
| `unreachable`, `certificate`, `address` | It can't be reached, its certificate isn't trusted, or it is in your own network and that wasn't allowed |
| `issuer` | The address you entered isn't sign by sign what the provider calls itself |
| `token: …` | The token wasn't right. `token: expired` and `token: issuedAt` usually mean that a clock is wrong |
| `noTime`, `signedInBefore` | Showing once more who one is: the provider doesn't say when, or let the person through without asking |

## Good to know

- Somebody who is locked out at the provider stays signed in here until the session ends. **Suspend** them here if they have to be out at once.
- "Nobody signs in with a password" leaves Owners and whoever manages the settings their password. Use long ones, and a second factor.
- Locked out all the same? `node packages/server/src/app/main.ts reset-password` on the server makes a code for a new password.
- The code: `packages/server/src/sso`, tests and the invented provider: `packages/server/test/sso`.
