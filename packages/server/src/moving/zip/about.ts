/** Lies in every ZIP file that we write, for somebody who finds it in ten years. With line breaks that every program shows. */
// no text
export const ABOUT_PARCELS = `This ZIP file is one whole base of ShareTable: tables, fields, records, views,
automations, interfaces and, if they were asked for, files. It is called a parcel.
Any program can read it. ShareTable makes a new base of it with "Import".

parcel.json            Everything but the records. Text in the format JSON.
records/<table>.jsonl  The records of one table, one line for each, also JSON.
files/<name>           The files, without an ending. Their real names are in the
                       records.

How it hangs together

- "tables" lists the tables. Each has an "id", which is also the name of its file
  in "records", and "fields" with an "id", a "name" and a "type".
- A line in "records" has "cells". Each entry is the ID of a field and its value:
  a text, a number, true, a date like 2026-12-26, or a time like
  2026-12-26T09:30:00.000Z in UTC.
- Choices, people and links are IDs. Choices are in "options" of the field, people
  in "people", and links name records of the other table.
- A file in a cell has "path" (its name in "files"), "filename" (its real name),
  "size" and "sha256".
- Fields that ShareTable works out, such as formulas, have no cell. What they
  showed is in "shown".
- "left" says what is not in here, and why.

Not in here: comments, the history, the trash, roles and rules for access, and the
values of secrets.
`.replaceAll('\n', '\r\n');
