# key

The key that encrypts secrets of scripts, the password of the mail server and the codes of authenticator apps (decision 016). `../dataFolder.ts` asks for it.

| File | Job |
|---|---|
| `keyFile.ts` | `keyOf`: reads `encryption.key`, makes it for a new folder, protects one from before |
| `protection.ts` | What a protection has to do |
| `windows.ts` | DPAPI, through Windows' own PowerShell |

- **Windows:** the file holds `dpapi:` and the key as Windows closed it. It opens only for the same account on the same computer. If an admin resets the password of that account (instead of its owner changing it), Windows can't open it any more either.
- **Mac and Linux:** the key as Base64, in a file that only the account of the server can read. If others can, the server doesn't start.
- **`SHARETABLE_KEY_FILE`**, on every system: the key is in a file somewhere else, for example a Docker secret, 32 random bytes as Base64. It is only read, never made or changed, and its rights are not checked, because Docker makes its secrets readable for all inside a container.
- A new key is made only where there is no database. Which key belongs to a database is stored in it (`data/accounts/keyCheck.ts`), so a wrong one is noticed before anything is encrypted with it.
- The key never stands on a command line, in a log or in an error.

A backup can't take the file along, because it opens nowhere else. It gets the key itself, closed with the password of the backups (`packages/server/src/backup/keyFile.ts`), and none without a password. `keyForRestore` closes it again for the new computer.
