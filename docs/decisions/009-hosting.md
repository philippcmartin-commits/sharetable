# 009 Where ShareTable runs, and Docker

Asked on 2026-12-25: does this need Docker, and how do other people reach the database?

**Decision.** ShareTable is one program and one data folder. The database (SQLite, part of Node) is a file in that folder, not a server of its own. Nobody connects to the database: browsers, tokens and AI programs talk to ShareTable, and only ShareTable opens the file. So every access goes through the same checks.

| Who hosts | How |
|---|---|
| One computer or office server with Windows | The installer. No Docker |
| A rented Linux server (VPS) or one of their own | The program as a systemd service, or the optional container image, built from the same program |

**Why Docker is never required.** It would put a virtual machine of several GB under a program that needs about 100 MB, and on Windows it needs administrator rights. A container solves the problem of many programs that must fit together; here there is one.

## On a VPS

A VPS is on the internet from its first minute, so its guide has more steps than the one for an office:

- Only a proxy (Caddy or nginx) with a real certificate answers from outside. ShareTable itself stays on 127.0.0.1, which needs no change of the server except the setting that names the proxy.
- Creating the first admin needs the one-time code that only the server's own screen shows, so no stranger can be faster.
- Backups go to a second place. A snapshot of the provider doesn't replace them: it can be taken in the middle of a write.
- Open tables are kept in memory. What that takes stands in `docs/guides/on-a-server.md`.

## Rules for the container

- One container and one volume, the data folder. The key file is in it, so the volume is as secret as the data. With a Docker secret and `SHARETABLE_KEY_FILE` the key is outside of the volume (decision 016).
- **Never two containers on one volume.** The lock refuses the second one. SQLite's fast mode needs [all its programs on the same computer](https://www.sqlite.org/wal.html), so the volume must be a local disk, not a network drive. More people need a bigger computer, not more containers.
- It runs without root rights. The restricted child process for scripts (003) stays; whether it works there has to be tested, not assumed.
- Inside a container the server has to listen on more than 127.0.0.1. That is the network setting, so the same rule holds: only with HTTPS, by our own certificate or by a proxy in front that the admin names in the settings. Without that name, headers like `X-Forwarded-For` stay ignored, because anyone can send them.
- Reaching it from the internet is up to whoever hosts it, with a VPN or such a proxy. ShareTable doesn't open anything by itself.

**Not tested.** It was built on a computer with Windows and without Docker, so neither Linux nor the image was tried yet. A search of the server's code on 2026-12-25 found nothing that only Windows has; `isolated-vm` for scripts comes with native code and has to be checked there. Either way is only called finished after it was built and tested somewhere: start, sign in, scripts, backup, update.
