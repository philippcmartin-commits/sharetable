# An address on the internet

People anywhere open your ShareTable at an address of your own domain, for example `https://app.example.com`, without installing anything. ShareTable stays on your computer.

> Tried with a stand-in for Cloudflare only, not yet with the real one. Tell us what doesn't fit.

## What you need

- **A domain that is managed at Cloudflare.** The free plan is enough. If your domain is somewhere else, add it there first, see below.
- **`cloudflared`**, Cloudflare's program for tunnels. The app says how to get it.
- **A second factor for everybody who manages ShareTable**, set up under "Your account". Without it the address isn't opened, and as long as it is open, nobody of them can switch it off. For all others, switch on "Second factor for everyone" in the settings.
- **A computer that is on.** While it is off or asleep, nobody gets in. For clients who come at any time, take [a rented server](on-a-server.md).

## Setting it up

1. In the setup choose "One that people reach over the internet". Or later, in the ShareTable app: "An address on the internet".
2. Type your domain and the word in front of it.
3. Cloudflare opens in your browser. Sign in and choose the domain.
4. The app shows the address and whether the connection stands. Try it on a phone without Wi-Fi.

From then on invites and shared links lead to that address. Who may see what, you decide in ShareTable as before.

Switch on **Always Use HTTPS** for the domain at Cloudflare (SSL/TLS, Edge Certificates). ShareTable sends people from `http://` to `https://` by itself, but this way nothing is sent in the clear at all.

At each new address you sign in at Cloudflare again, also if you did so before with `cloudflared`. Your earlier sign-in stays as it was.

## If your domain is somewhere else

A domain has one place where its entries are kept, its name servers. The free plan of Cloudflare works only if that place is Cloudflare. **Your website and your email depend on these entries**, so:

1. Add the domain at Cloudflare. It looks up the entries it can find.
2. Compare them one by one with the list at the company where the domain is now, above all those for the website (`A`, `CNAME`) and for email (`MX`, `TXT`). Add what is missing.
3. Set entries of a website that runs elsewhere to "DNS only", so that nothing changes for it.
4. If DNSSEC is on for the domain, switch it off first at the old place.
5. Only then change the name servers at the company where you bought the domain. It can take a day until everybody sees it.

If you don't want to touch that domain, take a second one just for ShareTable.

## What changes with it

- Anybody on the internet sees the page for signing in. Inside gets only who has an account, an invite or a link.
- Cloudflare makes the certificate, and everything passes through its computers in readable form. Its terms count for that. In the free plan it lets no file of more than 100 MB through.
- Devices in your own network use the new address too. The way with ShareTable's own certificate is closed meanwhile, because there is only one door. It comes back when you take ShareTable off the internet.
- If the app says that ShareTable isn't open for the address any more, somebody has changed the page "Network", a backup was restored, or another program uses the port. Take it off the internet and set it up again.
- "Take it off the internet" in the app closes it at once. The tunnel and the entry stay at Cloudflare until you delete them there.
