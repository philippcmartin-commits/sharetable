# server

Prepares a rented server with Linux in one command, `server <address>` (decision 038). Whoever types it is the administrator of that server.

| File | Job |
|---|---|
| `prepare.ts` | The steps, in order: look, say what will be done, ask, do it, look whether it answers |
| `account.ts` | The account without rights that Toastable gets, and running something as this account |
| `caddy.ts` | The program in front, Caddy, which has the certificate: installing it, and the lines for this address |
| `linux.ts` | The real server: its addresses, its ports, asking for a yes. Tests replace it |

- **Root writes nothing into a folder of the account.** It hands the program over through a folder of its own that the account can only read. Otherwise a Toastable that somebody has broken into could lead root elsewhere.
- **What is there stays.** Caddy keeps its other websites; if it doesn't accept the new lines, the old file comes back.
- Doing it again is no harm: it goes on where it stopped, and with a newer setup file it updates.
