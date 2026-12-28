# network

Who reaches the server. This computer always does, at `http://localhost`. Everybody else comes through a door that is closed until somebody with `settings.manage` opens it (decision 018).

| File | Job |
|---|---|
| `settings.ts` | Reading and storing what is wanted; the key of the authority, encrypted |
| `door.ts` | Opens, changes and closes the door; new certificate when the computer has another address or half of the time is over |
| `join.ts` | The link that brings another computer here, for the screen and for mails (decision 030) |
| `hosts.ts` | Names and addresses of this computer right now |
| `certificates.ts` | A small certificate authority and the certificate of the server |
| `der.ts` | The bytes a certificate is made of |

- **The door is a second server** (`../app/secondServer.ts`) with the same handlers, so that a mistake here never locks out the person at the computer.
- **The authority can only sign the names of this computer and private addresses** ("name constraints"). Its key can't be used to fake a website, even if somebody steals it.
- **A certificate for a name counts for everything that ends with it.** So a computer called `studio` is only reached as `studio.local`: `.studio` is an ending on the internet. Names with a digit or `-` can't be one.
- A host name that isn't on the list gets no answer, so a foreign website can't reach the server through a name of its own.
- Behind a proxy the address of the visitor is the last one the proxy wrote. Earlier ones come from the visitor and count for nothing.
- Tests listen on 127.0.0.1 only (`everywhere`). Never open the network for a test.
