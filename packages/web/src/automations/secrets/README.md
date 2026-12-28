# secrets

What the scripts of one base share: secrets, and addresses in the local network. The rules behind it are in decisions 016 and 024.

- `ScriptsMenu.tsx` the menu above the list of automations that leads to both.
- `SecretsDialog.tsx` the list, `SecretRow.tsx` one of them: who made it, who may use it, what uses it, and what is wrong there. `SecretDialog.tsx` a new one, or a new value.
- `ShareDialog.tsx` changes who may use one, `SharingChoice.tsx` the three answers, also for a new one. `sharingWords.ts` what they mean, and the sentences about it.
- `useSecrets.ts` the list, kept up to date. `secretWords.ts` what a name and a value must be like, and the sentences about use, allowing and deletion.
- `AddressesDialog.tsx` the addresses. `AddressList.tsx` and `useAddressList.ts` a list of them with the form for another one, also for `admin/ImportServers.tsx`. `addresses.ts` how one is written. `Secrets.module.css` the look of all of it.

A value is only ever in its password field: not in React state, not in a message, not in a log. The field is emptied in the moment the value is sent, also when that fails.
