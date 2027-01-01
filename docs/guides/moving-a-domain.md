# Moving a domain to Cloudflare

For [an address on the internet](public-address.md) your domain has to be managed at Cloudflare. This is how to get it there without your website or your email failing. You need about half an hour, and then some waiting.

In the examples the domain is `example.com` and Toastable gets `app.example.com`.

> Steps 1 to 5 were done like this with a real domain that has a website and email. Steps 6 and 7 have not been seen through to the end yet. If you don't want to touch your domain, buy a second one just for Toastable. Then nothing can happen to the first.

## In short

- You keep the domain at the company where you bought it, and keep paying there. Only the list of its entries moves.
- The entries say where your website is and where your email goes. **So copy them all first, compare them, and switch last.**
- You can go back at any time, as long as you delete nothing at the old place.

## 1. Write down what is there today

Sign in where you bought the domain, open the list of DNS entries and copy every line into a file: type, name, content, and for `MX` also the priority. Also write down the **name servers**, the names under "Nameservers". You need them to go back.

| Type | What it is usually for |
|---|---|
| `A`, `AAAA`, `CNAME` | the website, and other names such as `www` or `shop` |
| `MX` | receiving email |
| `TXT` | proof that your email is real (`v=spf1`, `_dmarc`, a name with `_domainkey`), and proof that the domain is yours |

Look whether **DNSSEC** is on. If it is, switch it off there and wait a day before step 5. Otherwise the domain can stop working for everybody.

## 2. Add the domain at Cloudflare

Make a free account at Cloudflare, add the domain and choose the plan "Free". Cloudflare looks for the entries it can find. Nothing has changed for anybody yet.

## 3. Compare, line by line

Hold Cloudflare's list against yours from step 1.

- **Add what is missing.** Names such as `google._domainkey` are easily missed. Without them your email can land in spam.
- **Set the entries of your website to "DNS only"** (grey cloud). Cloudflare likes to switch them to "Proxied" (orange), and not every website works with that.
- Entries for email have no cloud.

## 4. Ask Cloudflare before you switch

Cloudflare shows you two names of its own, such as `anna.ns.cloudflare.com`. They already answer. Ask one of them directly, in a terminal, and compare with your list:

```
nslookup -type=A example.com anna.ns.cloudflare.com
nslookup -type=CNAME www.example.com anna.ns.cloudflare.com
nslookup -type=MX example.com anna.ns.cloudflare.com
nslookup -type=TXT example.com anna.ns.cloudflare.com
nslookup -type=TXT _dmarc.example.com anna.ns.cloudflare.com
```

Ask for every name on your list, and ask the second one too. Go on only when all answers are the same as yours.

## 5. Change the name servers

At the company where you bought the domain, replace **all** old name servers with the two from Cloudflare and save. Don't do it right before an important email.

## 6. Wait, then look

It can take minutes, or up to two days. Meanwhile some people still get the old answers and others the new ones. That does no harm, because both are the same.

```
nslookup -type=NS example.com 1.1.1.1
```

Some routers answer such questions themselves, with what they knew yesterday, even when you ask another server. If the old names stay, open this address in a browser instead. It asks past the router:

```
https://dns.google/resolve?name=example.com&type=NS
```

If the new names stand there, the move is through, and only your own network is behind. A phone on mobile data shows what everybody else sees.

When Cloudflare's names stand there and Cloudflare calls the domain "Active", open your website, send yourself an email from another account and answer it.

## 7. Connect Toastable

Now follow [Setting it up](public-address.md#setting-it-up). The entry for `app.example.com` is made for you. It has to stay "Proxied" (orange), unlike those of your website. Then open the address on a phone without Wi-Fi.

## Going back

Put the old name servers from step 1 in again. The entries there are still as they were, if you deleted nothing. Before that, take Toastable off the internet in its app.

## If something is wrong

| What you see | Most likely |
|---|---|
| The website is gone or shows a warning | an `A` or `CNAME` entry is missing, or it is orange instead of grey |
| No email arrives | an `MX` entry is missing or has another priority |
| Your email lands in spam | a `TXT` entry is missing, often the one with `_domainkey` |
| The whole domain is gone for some people | DNSSEC was still on at the old place |
| Cloudflare still waits after two days | an old name server is still in the list, or one is misspelled |
