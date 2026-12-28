# baserow

A database out of Baserow, in three steps. What was entered is in `BaserowWay.tsx`, so going back keeps it.

- `BaserowWay.tsx` which step it is, and everything that was entered. It is unmounted when the import starts, and the login goes with it.
- `LoginStep.tsx` the address, and a token or an account. Whoever manages the settings can allow a server in the own network from here.
- `DatabaseStep.tsx` one of the databases that the login shows.
- `LookStep.tsx` what comes along and what doesn't, people, name and time zone, and the start.
- `FileHosts.tsx` a yes or no for each other server that holds files.
- `baserowTexts.ts` the words, what is missing, and what is sent.

The login goes along in every request. If the server refuses it or its address at a later step, the first one is shown again with the reason beside the field.
