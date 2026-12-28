# mail

What is stored about emails. Sending is in `../../mail`.

- `server.ts`: the one mail server. Its password is encrypted; this folder can't open it.
- `outbox.ts`: `collectMails` turns notifications that have waited long enough into waiting mails, one per record or, with more than `MAILS_AT_ONCE` records, one for all. `nextMail` and `saveResult` take them through their tries, `mailLog` shows them.
- `links.ts`: mails that `src/accounts` asks for: invites, links for a new password, and that one was changed. They have a row in `mails` like the others, go first and have no choice.
- `stepMails.ts`: emails of automations. `queueStepMail` counts, stores and saves the result of the step in one transaction. `step_mails` has the receivers and, until it is sent, the letter; `mails` has one row for each receiver.
- `stepReceivers.ts`: the address of a person at the moment of sending. The history has their name instead.
- `clock.ts`: `mendTimes` pulls back times that lie in the future because the clock of the computer was wrong. Otherwise no mail would go out until then.

The states: `waiting`, then for good `sent`, `failed`, `skipped` (nothing was left to tell) or `unknown` (the mail server got it and never answered).

A row in `mails` has no address, subject or text (those of an automation are in `step_mails`, and its letter is emptied afterwards). What a mail says is worked out when it is sent, from the notifications that carry its ID (`notifications.mail_id`), or from the link it belongs to (`link_id`). The secret of a link is made in that moment, so it never stands here. Rows are kept for 30 days.
