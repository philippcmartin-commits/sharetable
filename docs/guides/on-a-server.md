# On a rented server (VPS)

> Written, but not tried yet: ShareTable was built on Windows. Tell us what doesn't fit.

ShareTable needs one computer with a local disk. 1 GB of memory is enough to start: it takes about 160 MB, and an open table with 50,000 records and 21 fields adds about 120 MB (measured on Windows).

A rented server is on the internet from its first minute, so a program with a real certificate stands in front of ShareTable: Caddy, nginx, or the tunnel of a provider. ShareTable answers only to that program.

## With Caddy

1. Point a name such as `tables.example.com` at the server.
2. Make an account for ShareTable without administrator rights (`adduser sharetable`), sign in as that and run `./install.sh`. Then, as administrator, `loginctl enable-linger sharetable`.
3. Tell ShareTable about the program in front:

   ```
   sharetable open-for-proxy https://tables.example.com --door-port 4343
   ```
4. In Caddy's `Caddyfile`:

   ```
   tables.example.com {
       reverse_proxy 127.0.0.1:4343
   }
   ```
5. Open `https://tables.example.com` and type the code that `sharetable status` shows. Nobody can become the first admin without it.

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

Limits, such as the one against guessing passwords, count for each address. ShareTable believes only the program that connects to it. If visitors come through Cloudflare first and through Caddy or nginx after that, this program sees only Cloudflare, so all visitors would count as one: a stranger who guesses passwords locks out everybody else, and the audit log names the wrong address. So name the programs before it:

```
sharetable open-for-proxy https://tables.example.com --door-port 4343 --before "173.245.48.0/20 103.21.244.0/22"
```

These are only two of Cloudflare's networks. Take the whole current list from its website, and only networks in which nobody but this provider has addresses: whoever is in them can say who a visitor is. It stands under **More programs before it** on the page **Network**, too. Let your server's firewall accept visitors only from these networks, or somebody can go around the provider.

Caddy also has to pass on what the first program wrote. By default it replaces it: set `trusted_proxies` in its global options to the same networks. nginx passes it on with the lines above.

Nobody has tried this with a real provider yet. Look at the address of your own sign-in in the audit log: it must be yours.

## In a container

`deploy/Dockerfile` builds an image. It is never needed, only another way for those who have containers anyway.

```
docker build -f deploy/Dockerfile -t sharetable .
docker run --rm -v sharetable:/data sharetable open-for-proxy https://tables.example.com --door-port 4343 --from 172.18.0.0/16
docker run -d --name sharetable --restart unless-stopped --network proxy -v sharetable:/data sharetable
docker logs sharetable
```

- `--from` is the network of the proxy's container. Nobody else may connect.
- One container for one volume. The volume has to be a local disk, not a network drive.
- The volume holds the key too. To keep it apart, put 32 random bytes as Base64 into a Docker secret and name it with `SHARETABLE_KEY_FILE`.

## Backups

Set them up in the admin area, into a folder that is copied somewhere else. A snapshot of the provider doesn't replace them: it can be taken in the middle of a write.

To bring one back, stop the container and restore into an empty folder or volume, then start with that one:

```
docker run --rm -it -v new-data:/data -v /path/to/backups:/backups:ro sharetable restore --from /backups
```
