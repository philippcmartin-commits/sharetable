# syncs

Keeps tables of one base up to date in another one (decision 020). What a step reads and writes is in `../data/syncs`.

| File | Job |
|---|---|
| `service.ts` | `SyncService`: whose turn it is, and everything the routes ask |
| `round.ts` | `Round`: the work of one sync, a piece at a time |
| `beside.ts` | `restUnfit`: before one sync works for those beside it, each of them that lacks something rests |
| `asked.ts` | What a person asks for, with the rights it needs and the words when one is missing |

## Rules

- Every piece begins with the rights of the keeper on both sides. One is missing: the sync pauses, nothing is deleted, and those who manage access in either base are told.
- One sync can do work for its neighbours: types and options follow the source in all of them, and two links become one. So `restUnfit` comes first, in a round and when a person makes or changes a sync, and after that only those that are on count (`workingBeside`).
- One sync after the other gets a turn, and between two pieces everybody else. `Pace` makes the pieces as large as they can be without anyone noticing.
- Nothing in memory has to survive. What was read last, what is still to compare and what is equal is in the database, so a server that stops in the middle goes on with the next piece.
- A change brought over keeps the person, if they can be known there, and the chain of automations. So two automations that answer each other through a sync stop at the same limit as in one base.
- A change that came through more than 30 syncs is a circle: the sync that would pass it on pauses (`GoesRound`).
- A record that can't be saved is written into the log and passed over. A fault of the program is tried again each minute; after five the sync pauses. A file that can't get its content is a fault of its own sync only.
- In a restored installation nothing starts by itself until somebody lets it. Then everything is compared once.

Speed: `packages/server/test/syncs/measure.ts`. On a usual PC 50,000 records take about 15 seconds, and others wait at most 0.15 seconds for an answer meanwhile.
