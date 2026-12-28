# 029 Automations that tell people

Two steps: **Notify people** tells people of the base in their inbox, and by mail if they have chosen that. **Send an email** goes to any address. The second one carries data out of the base and speaks in the name of the installation, so it is what somebody with a stolen account would use first. In doubt the stricter way was taken.

## Who may send emails

`mail.send` ("Send emails") is a right of its own, beside `automation.edit`. By itself only an Owner has it. Whoever builds automations sees every record of the base, but could not carry anything out until now; that should stay a decision.

| What | Needs |
|---|---|
| Add an email step, or change one | `automation.edit` and `mail.send` |
| Move, describe or delete one, change other steps, test it | `automation.edit` |
| Publish an automation with one | both, because another step can change what the email says |
| "Send to me" after a test | both, and it only goes to the own account's address |
| Each email that goes out | whoever published the version still has `mail.send` |

The last line ends the emails of a stolen or closed account at once, also those that still wait for the mail server. No API token has this right, whatever its person may do, so no program with an AI has it either. An automation that arrives (moved in, copied, restored) and sends emails is a draft, also if it was published before: whoever publishes it answers for it.

"Notify people" needs only `automation.edit`. It reaches nobody who can't open the base.

## Values are text

A value from a record can be written by a stranger, for example through a form.

- **Addresses:** a comma, semicolon or new line separates only where the builder typed it. A value is one address or one person, or a list of them; one with two addresses, a name or a line break in it fails the run. The error says which place, never the value.
- **Subject:** one line, control characters become spaces.
- **Text:** marks (bold, lists, links) count only where the builder typed them, the same ones as in comments. A value stands in the text as it is. In the address of a link it is one encoded part; a value alone can be the target if it is `http(s)`. Only an address of this installation becomes a link by itself.
- **HTML** is made by us from the tree of marks, with everything escaped. No HTML of anybody gets in, no pictures, no styles.
- **Sender:** always the entered address, with the name of the automation. Nobody can choose another.

The receivers of one mail see each other, as everywhere. There is no hidden copy, because nobody would see whom an automation tells.

## Limits

| Setting | At first |
|---|---|
| Receivers of one email | 10 |
| Emails of one automation in any hour | 100 |
| Emails of all automations in any day; 0 turns them off | 500 |
| Notifications of one automation in any hour | 500 |

Every receiver counts. Beyond a limit nothing is sent, the run fails and says which limit it was. The count stays when an automation is deleted. The protection against loops counts what was sent because of one record too, so one that sends ten mails at each turn is paused much sooner.

**Strangers get half of the emails of a day.** Whoever has the link of a form can start its automation as often as the limits of forms allow, and would use up the emails of every other automation. So what goes back to such an answer, also through other automations in between, gets at most half of the emails of a day, all forms together. The other half is out of a stranger's reach.

## Once

The step sends nothing itself. In one transaction it counts, puts one row for each receiver into the queue of `src/mail` and saves its result. So a run that goes on after a crash finds the result and doesn't send again. Each receiver has their own tries.

Right before the text is handed over, the mail is marked. If the server ends in that moment, the mail becomes "unknown" and isn't sent again. Mails about notifications are sent twice in that case; here the letter of a customer would be worse twice than an honest "unknown".

The copy of the letter in the queue is emptied as soon as nobody waits for it. What stays is the result of the step in the history, as long as the history is kept, with who got it and how it went. People stand there by name, without the address of their account.

## Tests

A test counts nothing and sends nothing. It shows the mail as it would be. "Send to me" is there for a day.

## What a notified person reads

A message isn't stored as a text but in pieces: what was typed, and each value with the records and fields it is from. Every time it is read, in the inbox or for a mail, each value is looked at with the rights of that person at that moment, and becomes "…" if they can't see it. The link to the record is only there if they can open it. Who can't open the base isn't told; the history names them for the builder. Whoever has turned notifications off isn't told either, and the history doesn't say so.

By mail they get it as they have chosen for all notifications, and the text only if an admin has allowed texts in mails (013).

What a script gives out has no origin that anybody could know, so it is shown to everybody who is told. Whoever writes the script decides about it.

## Not built

Attachments, hidden copies, a list of allowed domains, templates, and mails that arrive as a trigger.
