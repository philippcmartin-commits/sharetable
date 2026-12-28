# notifications

Who is told what (decision 013), and the inbox. A stored notification has IDs only. Names, texts and rights are those of the moment of reading.

| File | Job |
|---|---|
| `levels.ts` | `effective` and `hears`: which level counts, and what it lets through. `chosenBy` reads the choices of many people at once |
| `tell.ts` | `tell` writes one notification. `Audience`: what somebody who is not here would see |
| `commented.ts` | `tellCommented`: mention, reply, comment. `commentGoes` |
| `assigned.ts` | `tellAssigned`: a person newly put into a field for people. Runs in every transaction with records |
| `spots.ts` | `Spots`: where one person finds a record, in the base or on a page |
| `notices.ts` | `visibleNotices`, the one way to read notifications, and `throughBases` |
| `messages.ts` | Messages of automations (decision 029): `tellMessage` writes one, `messagesOf` and `messagesInMail` read them |
| `messageParts.ts` | The text of a message for one reader: each value is looked at again, and becomes "…" if it is hidden from them |
| `people.ts` | Members of groups, names of accounts |
| `inbox.ts` | `listInbox`, `countUnread`, `markRead`, `noticesInMail` |
| `affected.ts` | Whose number may be another one after a commit, and the days that "today" means in rules |
| `choices.ts` | Levels, following and emails of a person |
| `cleanUp.ts` | Once an hour: after 180 days, or beyond the newest 2000 of a person |

## Rules

- A notification is written in the transaction that caused it, so both are there or neither.
- Nobody is told about what they did. `Cause.userId` decides, also for an automation that the person set off.
- Rights are checked twice: when it is written (the record as it is after the change) and every time it is read. Who was out of sight when it happened isn't told later.
- `gatesNow` comes from `../../app/wire.ts`. A `RecordStore` without it tells nobody. It is asked once per transaction, because the gates of one call share what they read about rules and fields. With 200 people to tell, that is most of the time.
- Failed automations are no notifications but alerts (`../automations/alerts.ts`): one line for each automation, which counts up until it is read. They count in the same number and are read in the same call.
- Whoever doesn't see the record in the base hears of it only if a published page with comments shows it to them (and the field, if they were put into one). The notification leads to that page and has its name instead of the table's: first a page for one record, then a list, then a list on a dashboard. The page is looked up at each reading and not stored, so it is always one that is open now.
- A comment tells each person once, over all its versions. An edit looks at the earlier ones.
- A mail (`noticesInMail`) leaves out more than the inbox: what was muted since, and records the person was taken off again.
- Everything that shows or counts goes through `visibleNotices`. A second way would sooner or later count something hidden.
- A message of an automation is kept in pieces, each value with the records and fields it is from. So it is looked at with the rights of the moment, like everything else here.
- "Read" only marks what the person can see now. So an entry that comes back into sight is still unread.
- While someone views as somebody else, it stays their own inbox, read with the rights of that person. Nothing can be marked then.
- The reason `reply` goes to the author of the first comment of the thread. Others in the thread can follow the record.

Speed: `packages/server/test/notifications/measure.ts`.
