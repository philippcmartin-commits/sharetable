# outgoing

Requests that this server sends to others: from scripts, for imports, when looking for new versions, and to the provider somebody signs in with. The danger is always the same: whoever names an address uses the server to reach this computer or the local network. So everything here is about where a request may go. It knows none of those who ask.

| File | Job |
|---|---|
| `destination.ts` | `addressIn`: what counts as an address. `destinationOf`: looks a name up once and gives the one address to connect to |
| `addresses.ts` | `isPublic`: whether an address is that of a computer on the internet |
| `request.ts` | `send`: one request to exactly one address |
| `unpack.ts` | The body, unpacked, never more than allowed |
| `places.ts` | `Places`: so many at once, the others wait in line |
| `failure.ts` | `OutgoingFailure`: its message is written for scripts, everybody else goes by its kind |

Used by `../automation/scripts/fetch`, `../moving/web` and `../sso/provider`.

## Rules

- **Check the address, then connect to that address.** Never give the name to Node again: it could mean something else by then. All addresses of a name have to be public.
- IPv6 is refused unless it is in the part that is given out to the internet, without its special ranges. So IPv4 inside IPv6 needs no list of its own.
- With IPv6 the devices at home have public addresses too. What shares its first 56 bits with an address of this computer counts as the local network. Not known here: the address of the router on the internet, which leads back inside if ports are open there.
- An exception is a host with a port. It counts for that name, or for a name that leads to that address.
- Sizes count after unpacking, and unpacking stops at the limit.
- No connection is used twice. Proxies in the environment don't count, and certificates are always checked.
- `send` follows no redirect. Whoever does sends each one through the checks again, from the start.
