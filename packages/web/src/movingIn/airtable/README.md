# airtable

A base out of Airtable, in three steps. Each step has its own request and its own errors; what was entered is in `AirtableWay.tsx`, so going back keeps it.

- `AirtableWay.tsx` which step it is, and everything that was entered. It is unmounted when the import starts, and the token goes with it.
- `TokenStep.tsx` the token. `TokenHelp.tsx` what a token is, where to make it and which rights it needs.
- `BaseStep.tsx` one of the bases that the token shows.
- `LookStep.tsx` what comes along and what doesn't, comments, name and time zone, and the start.
- `airtableTexts.ts` the words, and what keeps a token or a start back.

The token is only in React state and in requests. If Airtable refuses it at a later step, the first one is shown again with the reason beside the field.
