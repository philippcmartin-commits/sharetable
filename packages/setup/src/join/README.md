# join

Finds out what stands behind a link to join (`packages/shared/src/api/joinLink.ts`), before anything on this computer changes.

| File | Job |
|---|---|
| `find.ts` | The order: certificate, fingerprint, limits, then a second connection with exactly this authority |
| `ask.ts` | One request, with limits for time and length |
| `authority.ts` | Whether an authority may be installed at all |
| `readDer.ts` | Reads the bytes of a certificate, strictly |

**The link may come from an attacker.** Then its fingerprint fits their certificate, so the fingerprint alone is not enough:

- An authority is refused if it could vouch for more than one computer and private addresses, or if a kind of name is left without a limit. Also if it could speak for the whole network of a company (`company.local`).
- What such a link can still do: lead to a ShareTable of the attacker, as any link can. So the person sees the address and is asked whether they know who sent it.
- Until the fingerprint was compared, nothing is sent but the request for the certificate. The secret of the invite is never sent from here, only by the browser at the end.
- An authority without a line that limits it to servers (`extendedKeyUsage`) is refused: on Windows it would also count for signed programs and mails. Version 0.2.0 made them like that.
