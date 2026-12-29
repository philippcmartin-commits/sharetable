# 038 On a rented server

Builds on 009 (where Toastable can run) and 030 (guided setup).

**The same installation everywhere.** A rented server is a computer like any other, so Windows and Mac get the same setup file, with the address on the internet out of the setup (031). On Linux there is usually no screen, so there is one command: `server <address>` of the setup file, and in `packages/setup/src/server`.

**The setup only shows the way.** It asks for the system and the address and shows the lines to copy. It doesn't sign in on the server itself: for that it would need the password or key of a whole computer, and Toastable shouldn't ever hold those.

**One command on Linux.** It looks first, says what it will do, asks, and does nothing without a yes. Needs root, because it makes an account and installs a program.

- **Toastable runs with an account of its own** without rights, password or shell. Whoever breaks into it has the tables, but not the server.
- **Caddy stands in front**, from the packages of the system, never from an address of ours. It was chosen because it gets and renews certificates by itself and needs three lines. Whoever has nginx keeps it and does this by hand.
- **What is there stays.** Our lines are a file of their own beside those of others, and if Caddy doesn't accept them, everything is as before. If another program has the ports, nothing is begun.
- **Root never writes or follows anything in a folder of the account**, also not at an update: the new program is handed over through a folder in `/opt` that the account can only read.
- Doing it again goes on where it stopped, and is how a new version comes.
- The code for the first admin is only shown once people can open the address, in the terminal of whoever typed the command.

**Not done:** choosing a provider or renting anything, signing in with a key, changing entries of a domain, a firewall of the provider, other systems than those with `apt` or `dnf` and systemd. The page says so where it matters. A container stays possible and is never needed.

**How it is tried:** what it decides with a made-up server (`packages/setup/test/server`), and for real by `tools/build/tryServer.ts` on the Linux computers of GitHub, with a certificate that Caddy signs itself. A real address with a real certificate was never tried.
