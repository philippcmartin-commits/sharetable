# pages

Interfaces and their pages (decision 017): building, publishing, and what readers get. Records on a page come through the usual functions with a gate of that page; here is everything around them.

| File | Job |
|---|---|
| `building.ts` | `PageRequest`: one person and the interfaces of one base. What they can see of fields |
| `stored.ts` | Interfaces and pages as the database has them. Which interface a page belongs to, for the HTTP layer |
| `parts.ts` | Every place of a page that has to do with a table: fields, conditions, what it allows. Buttons and other pages it leads to |
| `fits.ts` | Whether a layout, a colour, a measure or a chart fits its fields |
| `problems.ts` | `problemsOf`: what is missing or doesn't fit, with its place in the settings |
| `rights.ts` | `needOwnReach` for saving a draft, `needPublishRights` for handing it out |
| `pages.ts` | Creating, changing, ordering, copying, removing |
| `publish.ts` | Publishing, what it would open to people outside, and taking back |
| `trash.ts` | Listing and restoring |
| `describe.ts` | The list of interfaces, a page for readers, a draft for builders |
| `cut.ts` | The settings of a page without what this reader or builder can't see |
| `measured.ts` | How values of a chart look whose field is not shown |
| `item.ts` | `readItem`: one number or chart |
| `groups.ts`, `tally.ts` | The groups of a chart, their order and names; counting and adding |
| `addresses.ts` | Buttons that open an address: names and IDs in their formulas, and what is wrong with one |
| `choices.ts` | Records that a link field of a page offers |
| `buttons.ts` | What a button of a page starts. The click itself is in `../automations/clicks.ts` |
| `acting.ts` | What a button writes into a record, or deletes, exactly as published |

## Building

- A draft is saved if everything in it exists and the person can read it. What was in it before and has been deleted since may stay; it is told as a problem.
- Whoever can't read a field or table of a draft can't save or copy it, because their answer leaves out what the page compares with it. They can give the page another name or place and take it back.
- A form page is stored, published and checked here. What it asks, how it is sent and which rights its questions need is in `../forms`. Whoever saves a value that a form fills in by itself could write it themselves, and sees the people and records in it.

## Publishing

- For each table the person needs, through the base: sight of all records (no record rule), of all fields of the page including those it doesn't show, and of everything that links and lookups bring from other tables; to change each field that can be changed; and to create, change, delete and comment as far as the page allows it. A button counts as changing. The refusal names the table and all that is missing there.
- A link to a form page works only while the page is published. Whoever publishes it anew or brings it back without `form.publishLink` leaves its links switched off.
- Rights come first, then problems: a page with one can't be published. `ifRevision` is the draft that the person has seen.
- Restoring a page shows it to its readers again. What the person could not publish comes back unpublished, and the answer says so.

## Reading

- A reader gets the settings cut to what they see: no condition, sort, group or colour on another field, no button that would do nothing, no such field in the `rows` of an open record, no link to a page that isn't published. The server goes on using all of it, so nothing gets wider.
- What was deleted is left out in the answer, and a condition on it matches nothing. `problems` says in one sentence that something is missing.
- Places on a dashboard are addresses, so a place that can't be shown becomes an empty text instead of moving the others.
- Without the table in the base, a reader gets the name of the page instead of the name of the table.
- A link field takes only records that the page offers (`linkChoices`), here and when saving. What is in the cell already may stay.

## Numbers and charts

- Settings come from the page. The request only names the place and the reader's own filter, which can use shown fields only.
- **A record with several values counts in each of its groups**, once each. So the bars can add up to more than `count`, which has the number of records.
- Empty is a group of its own behind the others. Too many groups: the smallest go into the rest at the very end, of dates the earliest, because a hole in time would be a lie.
- Options keep the order and colours of the field. Days, weeks (from Monday), months, quarters and years go by the time zone that the field shows (decision 035), and the key of such a group is its first day.
- Nothing to add up is `null`, nothing to count is 0.
- Every record of the table is looked at, with breaks for other requests. Speed: `packages/server/test/pages/measure.ts`.
