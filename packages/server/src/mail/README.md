# mail

Sends emails about notifications (decision 013), invites and passwords (decision 028), and those of automations (decision 029). Off until an admin enters a mail server. Start at `post.ts`.

| File | Job |
|---|---|
| `post.ts` | `Post`: a round every 30 seconds or at once for a link, the test mail |
| `server.ts` | The mail server in the settings: read, change, remove, its log |
| `smtp.ts` | `sendSmtp`: hands over one mail |
| `smtpTalk.ts` | One connection: say a line, wait for the reply. `SmtpError` |
| `message.ts` | Headers and text as they go over the wire |
| `wording.ts` | What a mail says |
| `marked.ts` | The text of an automation's email as plain text and as HTML, from the marks that comments have too |
| `linkLetter.ts` | Mails with a link, or about a password: whom they go to and with which link |
| `linkWording.ts` | What these say |
| `asked.ts` | Who asked for a new password on the page to sign in, until a little after the answer |

## Rules

- No transaction is open while the network is asked: write down what is due, send, write down the result. Rounds run beside everything else.
- Nothing but the greeting is said before the connection is encrypted, and the certificate is always checked. There is no switch for that. Without encryption only `THIS_COMPUTER` is possible, and the address behind the name is looked at too.
- The password is encrypted with `../accounts/encryption.ts` and the key file of the data folder. Host, port, encryption and user are part of it: for another server it has to be entered again. Otherwise someone could read it by sending us to a server of their own.
- Everything from people goes through `message.ts`. An address that isn't plain ASCII without spaces never reaches the server.
- Of a refusal only the reason and the number are kept. The words of a mail server can repeat an address or a text.
- A mail about a notification never has the name of a record, base, table or field, nor a value. The text of comments only comes along if an admin has allowed it.
- Pauses after a failure: 1, 5, 15, 60, 240 and 720 minutes, then it is given up. A final no (5xx) to the recipient or the content is given up at once. A problem of the server itself ends the round, because the next mail would fare the same.
- After the final dot other limits count: 10 minutes for the answer, as RFC 5321 asks. Whoever gives up earlier and tries again sends the same mail many times. No answer, or a broken connection from then on, is `unconfirmed`: the mail gets the state `unknown` and is never sent again, also if we stop meanwhile.
- An email of an automation is different: it is marked right before it is handed over (`markHanded`), and after a crash in that moment it is `unknown` instead of being sent again.
- HTML is only made in `marked.ts`, from a tree of marks, and every text in it is escaped.
- If the process is killed between handing over a mail and writing that down, the mail goes out a second time, with the same `Message-ID`.
- A secret of a link is made while its mail is written (`linkLetter.ts`) and only goes to the mail server. Never store it, log it or hand it back.
- Links lead to the address an admin entered (`linkAddress` in `../accounts/ways.ts`), never to `address()` or the one of a request.
- Two rounds never run at the same time.
- People take turns within a round (`served` in `post.ts`).
- Every name of a person in a mail goes through `nameInMail`, so that it is short and no link.
