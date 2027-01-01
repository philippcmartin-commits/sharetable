# viewLinks

Looking at an interface by link, without an account (decision 031), and changing something there (decision 034). Other folders import from `index.ts`; those below, which change tables and pages, from `approvals.ts`, `rows.ts` and `warnings.ts`. To read, start at `open.ts`, then `stranger.ts`.

| File | Job |
|---|---|
| `index.ts` | What the handlers call |
| `open.ts` | `Look`: whether a link is open now and with which pages, worked out at each request, for the asked page only |
| `stranger.ts` | What somebody with an open link can ask: the pages, a list, a record, a number, code, a file |
| `changing.ts` | What somebody with a link that may change something can do: change, create or delete one record, and find records for a link field |
| `writing.ts` | What strangers could write into on a page, as a part of what somebody says yes to |
| `tables.ts` | Sharing tables in one step: an interface, its pages and a link, all or nothing |
| `cut.ts` | What of a page, a record and a file goes to a stranger |
| `usedOptions.ts` | Which choices of a field stand in records that the page shows. The others aren't named |
| `links.ts` | For people: listing, making, changing and deleting links, and the link to try it out |
| `preview.ts` | In words what everybody with the link can read |
| `readable.ts` | Which fields can be read at each place of a page, by which it only sorts or filters, and the tables behind them |
| `fingerprint.ts` | What decides which values a page shows: its settings without the places of fields, everything its fields draw on, and the rules for everyone |
| `approvals.ts` | Around every change of tables, fields, pages and rules: whether pages stay in their links |
| `known.ts` | Settings and fingerprint of a page, remembered for one state of tables, rules and text |
| `untilWritten.ts` | An answer that holds until anything is written into the database |
| `pause.ts` | Long lists let others go first |
| `warnings.ts` | What a change means for strangers, in words: before it, or after something came back or a rule changed |
| `lane.ts` | How many questions through one link are worked on at once |
| `rows.ts` | The rows |

Rules

- **The rights come from the gate** of the actor `viewLink` (`src/access`), as for everybody. What is cut here is only what a page says beyond its records. Never make something safe by cutting it.
- **Writing**: ask everything again in the same turn that writes (`changingNow`), one record for each request, and answer with what the page shows of it. Nothing in the answer may say that there is a record, a field or a value that the page doesn't show.
- **More to write is never a yes by itself**, whoever publishes it: the page is left out until somebody confirms it with their password.
- **Closed answers once**: `closedLink()`, for a link that is unknown, over, switched off or lost its keeper, for a page that it doesn't have, and for a wrong password.
- **Never remember whether a link is open.** A lost right closes it at the next request. What is remembered hangs on everything it was worked out from (`known.ts`, `untilWritten.ts`).
- **Bringing back never says yes** (`way: 'back'`), except to exactly the state before the last deletion.
- **A page is open only while its fingerprint is the one that somebody said yes to.** Never ask who changed something instead. A new way to change what a field or a page shows goes through `RecordStore.structure` or `keepingApprovals`, and says who does it.
- Another content of the fingerprint closes every link at the next update, until people confirm the pages. That needs a step of the database that works it out anew.
- A new kind of page or a new part of one says in `cut.ts` and `readable.ts` what of it strangers get.
- The secret and the password never come here, only what is stored of them.
