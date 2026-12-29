# unpack

A parcel becomes a new base. Start at `unpack.ts`, which has the order of the steps.

| File | Job |
|---|---|
| `unpack.ts` | `unpackParcel`: all steps, the report, and the transaction that opens the base |
| `structure.ts` | Tables and fields: checked in memory, then saved |
| `settleAll.ts` | All fields at once through `settleField`, whatever names whatever; circles |
| `fieldInput.ts` | Stored options as a request would send them |
| `names.ts` | Names that fit and are there once |
| `defaults.ts` | Default values of the fields, and what is said if one can't come along |
| `people.ts` | Who the people of the parcel are here |
| `records.ts` | First pass: records, their numbers and files |
| `cells.ts` | The cells of one record |
| `comments.ts` | The comments of one record |
| `files.ts` | Copies files, checks size and checksum, asks for room |
| `links.ts` | Second pass: links |
| `pictures.ts` | Pictures of looks, before everything that names one |
| `gate.ts` | The `Gate` for a base on which nobody has a role yet |
| `views.ts` | Views |
| `automations.ts` | Automations and the buttons that start them |
| `pages.ts` | Interfaces and pages |
| `places.ts` | Extensions beside the tables. One of another workspace leaves its place empty |
| `compare.ts` | Third pass: what the other program showed against what was worked out here |
| `numbersAlike.ts` | Whether two numbers are the same, only rounded, or different |
| `look.ts` | `lookAtStructure`: what would be said about tables and fields, for a dry run |
| `remove.ts` | Takes away what didn't arrive |

- A result that can't be worked out here becomes a text field with the values that were shown, if there are any.
- Automations arrive switched off. Published versions and pages are published again if they would pass the check of a request now.
- **Only rounded** means: one number is the other with fewer decimals, or the precision of the field explains the gap. Nothing against 0 is different. A result that was empty there is compared, too.
- The counts of the other program are those that the parcel names (`counted`), otherwise those in its files.
- Links are sorted before they are saved, and each result is worked out once (`calculateAll`). Without that 50,000 records took minutes.
