# inbox

What a person was told: mentions, replies, records given to them, comments they follow, automations that failed, messages of automations. The number at the bell is in `state/inbox.ts`.

- `Bell.tsx` the bell with the number. It opens the inbox.
- `Inbox.tsx` the list by record, marking as read, muting a record.
- `InboxRecord.tsx` one record with what happened there.
- `InboxAlert.tsx` an automation that failed, with the way to its run. `alerts.ts` its words, and where it stands.
- `InboxWarning.tsx` something about the server, for whoever manages the settings: no backup, little space. `warnings.ts` its words, also for `admin/Backups.tsx`.
- `InboxMessage.tsx` what an automation told this person, with the way to its record.
- `InboxAccess.tsx` a role or a right somebody gave them. `accessNews.ts` its words, and where it leads.
- `InboxSync.tsx` a sync that rests, or records that left a copy. `syncNews.ts` its words.
- `texts.ts` the sentences, and the list after something was read.
- `BaseLevel.tsx` what one hears of a single base. The general choice and emails are in `account/Notifications.tsx`, that for a record in `comments/Following.tsx`.

The server reads names and texts with the rights of the moment, so an entry can be gone the next time. Decision 013 says why it is built this way.
