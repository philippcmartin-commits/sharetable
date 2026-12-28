# sso

Signing in with the account of a provider (decision 027). Each part is shown by one line in a screen of another folder.

- `Returned.tsx` the page `/sso`, to which the provider sends the browser back. It asks the server what came of it: signed in, invite accepted, account connected, or shown once more who one is.
- `SignInWith.tsx` the buttons below the form to sign in and in an invite, and for the page that covers a session that ended.
- `ConfirmWith.tsx` the same in the question for the password. It goes on in a new tab, so that nothing on this page is lost.
- `ProviderButtons.tsx` one button for each provider, and where to go if this isn't the address the provider knows.
- `Ties.tsx` in "Your account": what is connected.
- `Settings.tsx` for admins: the address, passwords, the list of providers. `ProviderDialog.tsx` one of them, `providerForm.ts` what stands in this form, what is missing and what is sent.
- `Sso.module.css` how all of it looks.
- `offer.ts` with what people can sign in here, and where they go on afterwards.

No text of the provider is ever shown: what it says may come from anybody.
