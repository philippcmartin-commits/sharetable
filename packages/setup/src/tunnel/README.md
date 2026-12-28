# tunnel

An address on the internet for the ShareTable on this computer, such as `https://app.example.com`, without opening anything in the router (decision 031). It uses `cloudflared`, a program of Cloudflare that the person installs. ShareTable neither downloads nor contains it.

| File | Job |
|---|---|
| `address.ts` | Makes one name of a word and a domain, and refuses everything else |
| `cloudflare.ts` | Finds the program, makes the tunnel and the name, and writes what the program is told |
| `keeper.ts` | Keeps the tunnel open beside the server, and says whether the connection stands |
| `leftOver.ts` | Ends a tunnel whose keeper was killed, on Linux and Mac |

The pages are in `../guide/public.ts`, `../run.ts` looks after the keeper.

- **The sign-in at Cloudflare is done by the person, in their browser.** What it leaves behind could change the names of the whole domain, so it is deleted when all is done. One that was there before may be for another domain: it is put aside (`cert.pem.before-sharetable`) and comes back. If that was cut off, the next try tidies up first.
- **Nobody comes in with a password alone** who manages this ShareTable: the server refuses to open until each of them has a second factor (`open-to-internet` in `packages/server/src/app/commands.ts`). As long as it is open, nobody of them can take theirs off, and whoever becomes one later has to set one up at the next step (`needsSecondFactor` in `packages/server/src/accounts/settings.ts`).
- The tunnel leads to the door for a program in front, which only this computer can reach. Cloudflare says who a visitor is in `X-Forwarded-For`.
- **The tunnel only runs while the server says that its door is open for exactly this address and port.** Otherwise it would lead to whatever else answers at that port. The page then says that nobody gets in.
- If anything fails while it is made, the tunnel is deleted, the door is as it was, and the person hears that the entry for the name is left at Cloudflare, which its program can't remove.
- Taking it back brings the way in for the own network back that was open before. The tunnel and the name stay at Cloudflare, because the right to change them is gone. The person is told what to delete.

Tests use a made-up program. No test has ever talked to Cloudflare.
