# On a rented server (VPS)

> Written, but not tried yet: Toastable was built on Windows. Tell us what doesn't fit.

Toastable needs one computer with a local disk. 1 GB of memory is enough to start: it takes about 160 MB, and an open table with 50,000 records and 21 fields adds about 120 MB (measured on Windows).

A rented server is on the internet from its first minute, so a program with a real certificate stands in front of Toastable, and Toastable answers only to that program.

The setup file shows all of this as steps with your address in them: open it on your own computer and choose **Set one up on a rented server**.

| The server has | What to do |
|---|---|
| Linux | One command, see below |
| Windows, or it is a Mac | Open the same setup file there as on any computer, and choose **One that people reach over the internet** ([An address on the internet](public-address.md)) |

## Linux, with one command

1. Rent a server with Ubuntu 24.04 or Debian 13. If the provider has a firewall of its own, let in 22, 80 and 443.
2. Where your domain is managed, let a name such as `tables.example.com` lead to it: an entry of the kind `A` with the address of the server.
3. Copy the file there and start it with that name:

   ```
   scp Toastable-Setup.run root@203.0.113.7:
   ssh root@203.0.113.7
   sudo sh Toastable-Setup.run server tables.example.com
   ```
   If the server has an ARM processor, the file is called `Toastable-Setup-arm64.run`.
4. It says what it will do and asks. Then it makes an account `toastable` without rights, installs Toastable for it, installs [Caddy](https://caddyserver.com) from the packages of the system, which gets the certificate, and lets in 80 and 443 if `ufw` or `firewalld` is on.
5. At the end it shows an address with a code. Open it and make the first account. Then switch on a second factor under **Your account**.

**A new version:** the same three lines with the new file. The tables are copied first.

**If Caddy is there already,** its other websites stay. The lines for Toastable stand in `/etc/caddy/toastable.caddy`, and the file from before in `Caddyfile.before-toastable`.

**To look after it,** put this in front of its commands, such as `status`, `stop` or `restore`:

```
cd /home/toastable && sudo -u toastable XDG_RUNTIME_DIR=/run/user/$(id -u toastable) HOME=/home/toastable .local/lib/toastable/toastable status
```

## By hand, or with another program in front

If nginx or Apache has the ports 80 and 443 already, or the server has no systemd:

1. Make an account for Toastable without administrator rights (`adduser toastable`), sign in as that and run `./install.sh`. Then, as administrator, `loginctl enable-linger toastable`.
2. Tell Toastable about the program in front:

   ```
   toastable open-for-proxy https://tables.example.com --door-port 4343
   ```
3. Let that program pass everything for this address on to `127.0.0.1:4343`. For Caddy: `tables.example.com { reverse_proxy 127.0.0.1:4343 }`, with a line break after `{` and before `}`.
4. Open `https://tables.example.com` and type the code that `toastable status` shows. Nobody can become the first admin without it.

With nginx, set `Host`, `X-Forwarded-For` and `X-Forwarded-Proto`, allow WebSockets, and send everything that comes over HTTP to HTTPS:

```
location / {
    proxy_pass http://127.0.0.1:4343;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    client_max_body_size 200m;
}
```

## Behind Cloudflare or another program before that

Limits, such as the one against guessing passwords, count for each address. Toastable believes only the program that connects to it. If visitors come through Cloudflare first and through Caddy or nginx after that, this program sees only Cloudflare, so all visitors would count as one: a stranger who guesses passwords locks out everybody else, and the audit log names the wrong address. So name the programs before it:

```
toastable open-for-proxy https://tables.example.com --door-port 4343 --before "173.245.48.0/20 103.21.244.0/22"
```

These are only two of Cloudflare's networks. Take the whole current list from its website, and only networks in which nobody but this provider has addresses: whoever is in them can say who a visitor is. It stands under **More programs before it** on the page **Network**, too. Let your server's firewall accept visitors only from these networks, or somebody can go around the provider.

Caddy also has to pass on what the first program wrote. By default it replaces it: set `trusted_proxies` in its global options to the same networks. nginx passes it on with the lines above.

Nobody has tried this with a real provider yet. Look at the address of your own sign-in in the audit log: it must be yours.

## In a container

`deploy/Dockerfile` builds an image. It is never needed, only another way for those who have containers anyway.

```
docker build -f deploy/Dockerfile -t toastable .
docker run --rm -v toastable:/data toastable open-for-proxy https://tables.example.com --door-port 4343 --from 172.18.0.0/16
docker run -d --name toastable --restart unless-stopped --network proxy -v toastable:/data toastable
docker logs toastable
```

- `--from` is the network of the proxy's container. Nobody else may connect.
- One container for one volume. The volume has to be a local disk, not a network drive.
- The volume holds the key too. To keep it apart, put 32 random bytes as Base64 into a Docker secret and name it with `TOASTABLE_KEY_FILE`.

## Backups

Set them up in the admin area, into a folder that is copied somewhere else. A snapshot of the provider doesn't replace them: it can be taken in the middle of a write.

To bring one back, stop the container and restore into an empty folder or volume, then start with that one:

```
docker run --rm -it -v new-data:/data -v /path/to/backups:/backups:ro toastable restore --from /backups
```
