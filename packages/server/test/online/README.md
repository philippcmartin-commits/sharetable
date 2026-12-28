# On the internet

Written by a tester who was told to break in and didn't build any of it, for a server that strangers can reach. They found seven holes on 2026-12-27, which are closed since. Each has its test here.

| File | Tries to |
|---|---|
| `mailTakeover.test.ts` | Open the accounts of others by entering a mail server |
| `mailAfterRights.test.ts` | Send emails after the right or the account is gone |
| `formMail.test.ts` | Send emails through a form: to more people, with more in them, or so many that others can't |
| `copyRights.test.ts` | Do more in a copy of a base than in the base |
| `secondFactorOff.test.ts` | Switch off the second factor of others |
| `behindProxy.test.ts` | Look like somebody else through one or two programs in front, get private answers into a cache, hide a request in another |
| `csvOtherProgram.test.ts` | Get a formula into a CSV file that is opened by a program with another separator |
| `noticeCounts.test.ts` | Learn from a notification how many records are hidden |
| `fixesAround.test.ts` | Get around the fixes of these holes: strangers behind a sync, a quote in a CSV file, a copy through a group. Fails while one is open |
| `strangersBehindSyncs.test.ts` | Not an attack: what comes of a stranger's answer is known as theirs through automations and syncs in turn |
| `bodies.test.ts` | Bring the server down with deeply nested values |
| `proxy.ts` | Set-up: a small program in front, as nginx is set up in the guide |
