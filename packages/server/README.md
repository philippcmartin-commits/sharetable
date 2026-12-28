# server

Folders in `src`, with the direction of imports from top to bottom. A folder never imports from one above it.

| Folder | Job |
|---|---|
| `app` | Start command, data folder, wiring, hourly jobs |
| `handlers` | One function per route: connects `http` with the parts below |
| `http` | Fastify, CSRF, origin, limits, registers `ROUTES` from shared |
| `live` | WebSocket, filters each update for its recipient |
| `updates` | The log of changes for the page "What's new", and looking for newer versions |
| `automation` | Matcher, queue, steps, schedules |
| `mail` | Emails about notifications: SMTP, waiting mails, the mail server in the settings |
| `backup` | Copies of the whole installation in a thread of its own, warnings, bringing one back |
| `accounts` | Sign-in, sessions, invites, second factor, users and groups |
| `access` | Combines grants and rules into `TableAccess` |
| `data` | The one gate: reads and writes with an `Actor`; recalculation; events |
| `formula` | Parser and evaluator, no database |
| `language` | In whose language the server speaks right now (`inLanguage.ts`), and sentences kept to be told later (`said.ts`) |
| `time` | Days and instants in time zones (`zones.ts`), days, weeks, months and quarters in a row (`intervals.ts`) |
| `db` | SQLite, migrations |
