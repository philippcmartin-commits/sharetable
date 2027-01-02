# account

Everything about the own account.

- `Front.tsx` the page around the forms before signing in.
- `SignIn.tsx` signing in, with a code if the account has an authenticator app.
- `SignInAgain.tsx` the same over a page whose session ended. It names the person, and somebody else begins with nothing.
- `NothingKept.tsx` instead of the app in a browser that blocks cookies: which address to allow, or how to go on in another one.
- `Forgotten.tsx` asks for a mail with a link for a new password. The page says the same for every address.
- `NewAccount.tsx` the first account (then `../firstSteps`), accepting an invite, and a new password behind a link. `InviteForAccount.tsx` an invite whose address has an account by now.
- `ConfirmPassword.tsx` the question for the password before a sensitive change.
- `Account.tsx` the own account screen: language, password, second factor, sessions and API tokens.
- `LanguageChoice.tsx` the language: in the own account, and below the card for whoever isn't signed in.
- `PasswordSection.tsx` changes the own password, with ending other access.
- `SecondFactor.tsx` sets up, replaces or turns off an authenticator app.
- `Notifications.tsx` the own notification levels, per-base levels and email choices.
- `NotificationsChoices.ts` the level labels, options and time zones for notifications.
- `NeedsApp.tsx` stands in place of the app while an account needs an authenticator app and has none.
- `TotpSetup.tsx` shows the QR code and key while setting up, and checks one code.
- `RecoveryCodes.tsx` shows recovery codes once, with copy and file download.
- `Sessions.tsx` lists where the account is signed in and signs out another device.
- `deviceName.ts` turns a user agent into a short device name such as Chrome on Windows.
- `Tokens.tsx` lists API tokens with what they may do, removes one and shows a new secret once.
- `TokenForm.tsx` makes a token or changes one: name, bases, switches, expiry. `TokenBases.tsx` the bases, each with all tables or some; `TokenTables.tsx` the tables of one base with their rights.
- `tokenDraft.ts` what stands in this form, what is missing in it and what is sent. `tokenRights.ts` which right needs which, and the words for them, also in the list of an admin.
- `codes.ts` groups a TOTP secret and writes the recovery codes file text.

Secrets of links stand behind the "#" of the address, so no server and no log gets them.
