# Signing in

How you get in, and what happens if you can’t any more. Passwords, the second factor and connected accounts are your own: you find them in **Your account**, in the menu at your name. How somebody gets an account: see *People*.

## Forgot your password?

If emails with links are possible, the page to sign in has **Forgot your password?**. You type your email address and get a link that works once, for one hour. The page says the same for every address, so that nobody learns who has an account. There is one email an hour for each account.

After it you are signed out everywhere, also your API tokens end, and an email says that the password was changed. Your second factor stays.

Owners, and whoever manages people, settings or access, get no link this way: whoever can read their mailbox could take over everything. Another admin makes them one. Whoever has no password reads in the email with which provider they sign in.

## The second factor

Everybody sets up their own second factor in **Your account**: **Set up an authenticator app** shows a QR code and a key, then recovery codes, once, with **Save as a file**. From then on, signing in asks for a code from the app.

An installation can require this of everyone; an admin sees it as the setting **Second factor for everyone**. An admin can also take somebody's second factor away, for example when the phone is lost; from then on the password alone is enough, until a new app is set up.

## Signing in with a provider

If an admin has connected a provider, such as Microsoft, the page to sign in has a button for it.

- Connect it in **Your account**, or accept an invite with it. Then you may have no password.
- Before something sensitive, it can take the place of your password, in a new tab.
- Your only way in can't be disconnected.

Whoever is locked out at the provider stays signed in here until the session ends. **Suspend** them if they have to be out at once. How to connect a provider: see *The network*.
