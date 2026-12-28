# Linked records

A field of the type **Link to records** connects each record of one table with records of another table, or of the same table. A cell can hold **Any number of records** or **One record at most**. In the cell you search the other table by name and add what you find; the records you linked are removed from the cell with a click, never deleted.

If the record is not there yet, type its name and choose the last line of the list: it is made in the other table and linked at once, and **Undo** takes back both. You need the right to create records there, and its first field has to be one for text. The list of a choice works the same way for a new option, for whoever may change the field.

When you make the link, you can add a field to the other table as well: it shows the same links from the other side. Whoever looks there sees which records of yours point at theirs.

Three more fields read what is behind a link:

- **Lookup** shows a field of the linked records. It looks like the field it looks at: a date looks like a date, a choice like a choice.
- **Rollup** works out something over the linked records, written as a formula over `values`, for example `SUM(values)` or `MAX(values)`.
- **Count** counts the linked records.

A web address that a lookup or a formula shows is a link when it is the whole text and begins with `https:`, `http:` or `mailto:`.

All three are worked out by the server; you cannot type into them. If a link is empty, they are empty too.

In a filter, a condition on a link asks which records are linked; a condition on a lookup is about its items, and a record counts when at least one of them matches.

Linked records are the way to build a real structure: one table of clients, one of invoices, and every invoice linked to its client.
