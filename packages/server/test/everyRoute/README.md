# Every role on every route

Each route of the API is asked by everyone who could ask: every role, strangers, tokens (also for one table, and for the one beside it), people with one table only, a role made here, someone who only manages settings, a token whose owner may no longer make tokens, and an Owner who looks through someone else's eyes. That goes through a real server and a real data folder.

| File | Contains |
|---|---|
| `cast.ts` | Who there is, the base they ask about, and a server with a copy of it for each test |
| `matrix.ts` | What each of them should get, in words of decision 002, and the comparison |
| `conditions.ts` | What applies on top of the role: the password again, the required second factor, the entry in the audit log |
| `accounts.test.ts`, `access.test.ts`, `structure.test.ts`, `records.test.ts`, `notifications.test.ts`, `automations.test.ts`, `pages.test.ts`, `forms.test.ts`, `network.test.ts`, `ai.test.ts`, `backups.test.ts`, `moving.test.ts`, `airtable.test.ts`, `overview.test.ts`, `extensions.test.ts`, `syncs.test.ts`, `sso.test.ts`, `sharing.test.ts` | One example request per route, one file per file of routes |
| `recordCases.ts` | The examples for records, also asked through pages |
| `doors.ts` | Interfaces and pages of every kind around the base, and the doors that must stay closed |
| `doors.test.ts` | Generated: every route that takes a page, through every closed door and for everything the page doesn't show |
| `doorsOpen.test.ts` | What the open page gives, and nothing more |
| `pagesClosed.test.ts` | Generated: every route with a page in its address, for pages out of reach, of other interfaces and bases, unpublished and in the trash |
| `attacks.test.ts` | A closed table on every route with a table in its path, and SQL in every text someone can send |

For each route the test checks who gets an answer and who gets which refusal, that a refused request changed nothing (sessions and known browsers included), that nothing is changed if the entry in the audit log can't be written, and that nobody outside the base reads anything from it.

- What is expected is written by hand and never taken from `ROUTES`. Otherwise a loosened guard would loosen the test too.
- A new route does not compile here until it has its example. A new file of routes needs a new test file and its name in `Tested` in `matrix.ts`.
- Rules for fields and records are not part of this. They have their tests in `test/access`, `test/query`, `test/records` and `test/exports`.
