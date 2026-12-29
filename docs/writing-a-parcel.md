# Writing a parcel

A parcel is one whole base in a form that Toastable takes in. Write one to bring data from a program that Toastable can't read by itself. This page is for people who write programs, and for an AI that is asked to do it. A base of Toastable can be downloaded as a parcel too, so the quickest way to see how something looks is to build it there and download it.

**For simple tables you don't need this.** Several CSV files become one base, with links between them.

## What it is

A folder, or a ZIP file of it:

```
parcel.json              everything but the records
records/<table ID>.jsonl the records of one table, one line of JSON for each
files/<name>             files, if there are any
```

All text is UTF-8. In a ZIP file only "stored" and "deflate" work, without a password, up to 4 GB. The folder itself may be in the ZIP file or not.

## A small complete example

`parcel.json`:

```json
{
  "format": "toastable-parcel", "version": 1,
  "from": { "program": "My old program", "id": null, "readAt": "2026-12-26T09:00:00.000Z" },
  "base": { "name": "Studio", "timeZone": "Europe/Berlin" },
  "people": [{ "id": "usr00000000000001", "name": "Ada Example", "email": "ada@example.com" }],
  "tables": [
    {
      "id": "tbl00000000000001", "name": "Projects", "primaryFieldId": "fld00000000000001", "views": [], "records": 2,
      "fields": [
        { "id": "fld00000000000001", "name": "Name", "type": "text", "options": {} },
        { "id": "fld00000000000002", "name": "State", "type": "singleSelect", "options": { "options": [
          { "id": "sel00000000000001", "name": "Open", "color": "blue" }, { "id": "sel00000000000002", "name": "Done", "color": "green" }] } },
        { "id": "fld00000000000003", "name": "Tasks", "type": "link", "options": { "tableId": "tbl00000000000002", "reverseFieldId": "fld00000000000012", "side": "from" } },
        { "id": "fld00000000000004", "name": "Hours", "type": "rollup", "compare": true, "options": { "linkFieldId": "fld00000000000003", "targetFieldId": "fld00000000000013", "filter": null, "formula": "SUM(values)" } }
      ]
    },
    {
      "id": "tbl00000000000002", "name": "Tasks", "primaryFieldId": "fld00000000000011", "records": 2,
      "fields": [
        { "id": "fld00000000000011", "name": "Task", "type": "text", "options": {} },
        { "id": "fld00000000000012", "name": "Project", "type": "link", "options": { "tableId": "tbl00000000000001", "reverseFieldId": "fld00000000000003", "side": "to", "single": true } },
        { "id": "fld00000000000013", "name": "Hours", "type": "number", "options": { "precision": 1 } },
        { "id": "fld00000000000014", "name": "Due", "type": "date", "options": { "format": "local" } },
        { "id": "fld00000000000015", "name": "Who", "type": "singleUser", "options": {} },
        { "id": "fld00000000000016", "name": "Papers", "type": "attachment", "options": {} }
      ],
      "views": [{ "id": "viw00000000000001", "name": "By day", "config": { "type": "grid", "filter": null, "sort": [{ "fieldId": "fld00000000000014", "direction": "asc" }], "fields": [], "color": null, "group": [], "rowHeight": "short" } }]
    }
  ],
  "automations": [], "interfaces": [],
  "left": [{ "where": "Projects / Chart", "what": "view", "how": "missing", "why": "There are no charts in views", "original": "bar chart by state" }]
}
```

`records/tbl00000000000001.jsonl`:

```json
{ "id": "rec00000000000001", "number": 1, "createdAt": "2026-01-05T08:00:00.000Z", "cells": { "fld00000000000001": "House", "fld00000000000002": "sel00000000000001", "fld00000000000003": ["rec00000000000011", "rec00000000000012"] }, "shown": { "fld00000000000004": "5.5" } }
{ "id": "rec00000000000002", "number": 2, "createdAt": "2026-01-06T08:00:00.000Z", "cells": { "fld00000000000001": "Roof" }, "shown": { "fld00000000000004": "0" } }
```

`records/tbl00000000000002.jsonl`:

```json
{ "id": "rec00000000000011", "createdAt": "2026-01-05T08:00:00.000Z", "createdBy": "usr00000000000001", "cells": { "fld00000000000011": "Draw", "fld00000000000013": 2, "fld00000000000014": "2026-02-01", "fld00000000000015": "usr00000000000001" } }
{ "id": "rec00000000000012", "createdAt": "2026-01-05T08:00:00.000Z", "cells": { "fld00000000000011": "Build", "fld00000000000013": 3.5, "fld00000000000016": [{ "path": "plan000000000000001", "filename": "plan.txt", "size": 5, "sha256": "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824" }] } }
```

`files/plan000000000000001` holds the five letters `hello`.

## Check it

```bash
node tools/check-parcel.ts <folder or ZIP file>
```

Run it in a copy of this repository, with its packages installed. It makes a base of the parcel in a new, empty Toastable on this computer, throws that away, and says in words what is wrong. Nothing is sent anywhere. **Go on until it says GOOD** (exit code 0). What can't come along at all goes into `left`: then the check knows that it is on purpose, and the person reads why.

## The parts

**IDs** are three letters and 14 letters or digits: `tbl` table, `fld` field, `rec` record, `viw` view, `sel` choice, `usr` person, `wfl` automation, `itf` interface, `pag` page. Make them up, for example by counting. They only have to be there once and fit together; the base gets new ones.

**Fields:** `type` and `options` belong together.

| Type | Options | Value in `cells` |
|---|---|---|
| `text`, `longText`, `url`, `email`, `phone` | `{}` | a text; line breaks only in `longText` |
| `number` | `{ "precision": 2 }` (0 to 8) | a number |
| `currency` | `{ "precision": 2, "symbol": "€" }` | a number |
| `percent` | `{ "precision": 0 }` | a number, 0.5 is 50 % |
| `duration` | `{ "format": "h:mm" }` or `h:mm:ss`, `h:mm:ss.S` | seconds |
| `rating` | `{ "max": 5 }` (1 to 10) | a whole number |
| `checkbox` | `{}` | `true`, or no entry |
| `singleSelect`, `multiSelect` | `{ "options": [{ "id", "name", "color" }] }`, at most 2000 | the ID of a choice, or a list of them |
| `date` | `{ "format": "local" }` or `iso`, `friendly`, `us`, `european` | `"2026-12-26"` |
| `dateTime` | `{ "format": "local", "hour12": false, "timeZone": null }` | `"2026-12-26T09:30:00.000Z"`, always UTC |
| `singleUser`, `multiUser` | `{}` | the ID of a person, or a list |
| `attachment` | `{}` | a list like in the example |
| `link` | `{ "tableId", "reverseFieldId", "side", "single" }` | a list of record IDs |
| `lookup` | `{ "linkFieldId", "targetFieldId", "filter": null }` | none |
| `count` | `{ "linkFieldId", "filter": null }` | none |
| `rollup` | as for a lookup, and `"formula": "SUM(values)"` | none |
| `formula` | `{ "formula": "{fld00000000000013} * 2" }` | none |
| `autonumber`, `createdBy` | `{}` | none, it comes from `number` and `createdBy` of the record |
| `createdTime` | `{ "withTime": true }`, and `"timeZone"` for one of its own | none, it comes from `createdAt` |
| `modifiedTime`, `modifiedBy` | `{ "watchedFieldIds": null }`, and `"withTime"` for the time, `"timeZone"` as above | none, it comes from `modifiedAt` and `modifiedBy` |

Colours: `blue`, `cyan`, `teal`, `green`, `yellow`, `orange`, `red`, `pink`, `purple`, `gray`.

**Default values** are optional: `"default"` beside `options` says what new records begin with. `{ "is": "value", "value": … }` with a value as in `cells`, `{ "is": "now" }` for a `date` or `dateTime` when the record is made, `{ "is": "maker" }` for a person who makes it. Not for links, files and what is worked out. The records of the parcel stay as they are: an empty cell doesn't get one.

**Links** have two sides if the other table shows them too. Then each field names the other one as `reverseFieldId`, one has `"side": "from"` and the other `"to"`. A link with one side has `"reverseFieldId": null, "side": "from"`. The records of one side are enough.

**Formulas** name fields by their ID in curly brackets. The functions are in `packages/server/src/formula/functions`. Give such a field `"compare": true` and put what the old program showed into `shown` of each record, as text: numbers without a currency, with a point, days as `2026-12-26`. A result that was empty there has no entry; a record without `shown` isn't compared at all, so give it an empty `{}` if every result was empty. Then the person sees where a result differs. If a formula can't be worked out here, the field becomes a text with these values, so nothing is lost.

**The first field** of a table (`primaryFieldId`) names its records. It can be a text, number, date, formula or autonumber, but no choice, link, checkbox, person or file.

**Records:** `id`, `createdAt` and `cells` have to be there. An empty cell has no entry. `number` is the place in the table and what an autonumber shows. Optional: `createdBy`, `modifiedAt`, `modifiedBy`.

**People** are matched with accounts by their address, if the person who imports wants that. All others stay as a name.

**Files:** `path` is the name in `files`: 16 to 64 small letters and digits, made up by you, never the name of the file. `filename` is the real one. `size` in bytes and `sha256` have to be right.

**Views, automations, interfaces** can be empty lists. Then each table gets a view with everything. For more, download a base that has them and look. Automations always arrive switched off.

**`left`** says what the parcel could not take along: `where` in words, `what` (`field`, `formula`, `view`, `record`, `value`, `link`, `file`, `person`, `automation`, `step`, `interface`, `page`, `form` or `other`), `how` (`missing` or `changed`), `why`, and if possible `original`. A key `said` in the reports of Toastable is for its own translations: leave it out. **Never leave something out in silence.** Never put a password, token or key into a parcel.

**`counted`** is optional, and only for a program that reads the other one by itself: how much there was, also of what it had to leave out, such as `{ "fields": 12, "records": 340 }`. The report shows these numbers beside those of the new base. The names are `tables`, `fields`, `views`, `records`, `comments`, `links` (one with two sides counts once), `files`, `automations`, `interfaces` and `pages`.

## Frequent mistakes

- A record names the *text* of a choice instead of its ID, or a link names the title of a record.
- A date in the form of a country, such as `26.12.2026`, or a time without `Z`.
- Numbers as text (`"3.5"`), or 50 for 50 %.
- IDs of the old program. They need the form above. Keep a list from old to new while you write.
- A line in `records` goes over several lines. One record is one line.
- A record file with another name than the ID of its table. Then its records would be missing; the check says so.
- `null`, `""` or `[]` for every empty cell. It works, but makes the file large.
- `"records"` of a table has to be the number of its lines.
- Extra entries that this page doesn't name. In `parcel.json` they are refused, because they are mostly a typing mistake.

Limits: 1000 tables, 1000 fields and 1000 views for each table, 32 MB for `parcel.json`, 8 MB for one line, 10,000 entries in `left`.

## Bring it in

"Import" in a workspace, then the ZIP file. It needs the right to make a base there. The base is only visible once it is complete, and the report says what came along.
