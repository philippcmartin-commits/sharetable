# live

Tells open screens what changed. Start at `live.ts`. The messages are in `packages/shared/src/api/live.ts`, the door (origin, cookie) in `../http/live.ts`.

| File | Job |
|---|---|
| `live.ts` | `Live`: all connections, when to deliver, `accessChanged()`, `close()` |
| `tell.ts` | `Teller`: what one connection is told, with session and rights looked at before each delivery |
| `connection.ts` | `Connection`: one socket. Reads messages, keeps the newest `watch`, notices dead and slow clients |
| `quota.ts` | `Quota`: messages and named records per person and minute, over all connections |
| `budget.ts` | `LiveBudget`: records per person and hour. Separate from the budget for reading, and a revision counts once |
| `feed.ts` | `Feed`: commits of one base until everyone has heard of them, and several commits as one `Changes` |
| `inbox.ts` | The number of unread notifications: counting, and noticing that "today" is another day |
| `automations.ts` | Which automations and runs a screen hears of, if its person builds automations |
| `describe.ts` | The answers to "read base", "list interfaces" and "read page" in short |
| `watch.ts` | `Watch`: what one connection has on its screen, door by door |
| `part.ts` | `Part`: the tables watched through one door, and the messages about their records |
| `fetch.ts` | Whether the client has to fetch again, and whether that is `access`, `structure` or `interfaces` |
| `showing.ts` | Records that look different although nothing was saved in them, because of a linked record |
| `rights.ts` | What decides which records a person gets, as text, to notice that it changed |
| `limits.ts` | All numbers |

## How a delivery works

1. 50 ms after the first commit each connection that watches the base has its turn. It gets everything up to that moment, so it fits what a query says then.
2. Its session is looked up without counting as use, and a new gate is made.
3. If the rights are not those of the last time, the only message is `access`. The rights include the shape of fields that rules read and the days that "today" and the like mean now, so the check every 30 seconds notices a new day.
4. If the answer to "read base" is another one for this person, or values were converted in a table they read, the message is `structure`. Whoever sees no difference hears nothing.
5. `Eyes` look at the base before and after with the same gate. A record is sent if the person sees it now and it was saved, came into sight or looks different to them. That comparison is what keeps changes of hidden records silent.
6. Only records whose names or links look different are compared as text, at most 1000. Above that the message is `table`.
7. In long work there are breaks for other requests. Afterwards commits, session and rights are looked at again, and if something changed, all of it is thrown away and done anew. The third time it is done without breaks.
8. After the news the newest `watch` takes effect, answered by `watching`. Every named ID that this person can't see is answered with `gone`, the same for hidden, deleted and invented ones. Later, `gone` is only said about records that were named and visible.

## Doors

- Each watched table can name a page (decision 017). Tables with the same door are one `Part`, with a gate of that page and with its own memory of who was told what. Each message says for which door it is. Without one it is the base, which is closed for whoever only has an interface.
- A door that is closed looks like a table that is closed: named records are "gone", and nothing follows.
- If a page groups, measures or sorts by a field without showing it, another name of a linked record there is answered with `table`. A change in a field that only the filter reads says nothing, unless a record comes or goes.
- `interfacesChanged()` is called after everything that was saved about interfaces and pages. Each person's list is then compared with the one before, so a reader hears nothing about drafts. A page that opens something else since it was published comes as `access`.
- A field of a watched page with another name is `structure`, also for someone without the base.

## The number of unread notifications

Needs no watch. After a commit the connections of people whose number may have changed (`../data/notifications/affected.ts`) are due, also after `access`, after `inboxChanged()`, which the route for "mark read" calls, after `interfacesChanged()`, and when a rule for records with "today" gets another day in its time zone. New views and options change nothing here. The number is counted anew with the rights of that moment and sent only if it differs from the last one, so nothing hidden shows.

## Automations

`automationsChanged()` and `runsChanged()` note something for the screens that show the base. Whether the person may see automations is asked when it is sent. The messages only have IDs, and a screen that hears of more than 50 runs at once is told to fetch its list.

## Rules

- After the COMMIT of a change of roles, groups, rules or accounts `accessChanged()` is called, after everything else about accounts and sessions `check()`. `../app/telling.ts` does it for all routes. If one is forgotten, the change is noticed at the next message or check, 30 seconds at the latest.
- No IDs, values or cookies in the log. Of an error only its kind and place are written.
- Nothing here writes to the database.
- A result that changed with the time is sent with the revision the record had before, so a client must not skip a record because it knows the revision.
- Every message and every answer with records has `readAt`, taken before the reading starts (`moment` in `../data/query`). With it a client puts them in order. The rules for clients are at `LiveMessage`. It is a time and not a counter of commits, because a counter would tell that something hidden changed.
- What is used up here is answered with `table` and is not written to the audit log: nobody does anything wrong by watching.
- A renamed person is not a change of a record, so nothing is sent.

Speed: `packages/server/test/live/measure.ts`.
