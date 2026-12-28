# Syncs between bases

A sync keeps a copy of a table in another base and brings it up to date by itself. The table it is taken from is the **source**, the new table is the **copy**.

## Making one

Open the base that should get the copy. Choose **New table**, then **Sync from another base**. The last step says who will be able to see it. You need to manage access in both bases, because people who can't open the source may see a part of it in the copy.

- **Fields:** only those you choose come along, also later. Results come as plain values. For each table that a chosen link leads to, you decide whether it comes along too, see *Links in a synced table*.
- **Records:** all, or only those that match conditions. A record that no longer matches leaves the copy, and is back when it matches again.
- **One way:** in the copy these fields can only be read.
- **Both ways:** what people change in the copy changes the source too. You can also let new records, deleted records and new options go back. If both sides change the same field at the same time, the source wins, and the other value stays in the history of the record. So does a change that no longer fits because the field got another type.

Fields that you add to the copy yourself never go back.

## In the copy

A sign at the table and beside each field that comes from there says whether it can be changed here. The button **Synced** above the records explains the same in words. In the history, such changes say "through the sync".

## Looking after it

**Syncs** in the list of a base shows all of them and what happened. There you can change a sync, pause it, compare all records, or end it. The copy then stays as an ordinary table.

A sync works with the rights of the person who made it. If they lose one of them, or if the source or a field of the conditions is gone, it pauses and nothing is deleted. A line above the copy says so, and people who manage access hear of it in their notifications. Somebody else with the same rights can take it over; syncs whose tables are linked go together.
