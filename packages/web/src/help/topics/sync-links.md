# Links in a synced table

A link stays a real link only if the table it leads to is synced too, between the same two bases and by the same person. Otherwise the copy has only the names of the linked records, as text.

## When you make the sync

For each table that a chosen link leads to, you are asked whether it comes along. If it does, you choose its fields, its records and its direction as for the first table, and it becomes a second table in your base. Nothing comes along that you didn't choose.

If the link goes back, people can change it in the copy. If new records of the linked table go back too, they can also make one while they choose a link: it is made in the source.

## When you have only the names

Open the menu of the field. The page **Syncs** offers the same two ways.

- **Make it a real link** brings the linked table along now. The field stays the same one, so views and automations keep it. Before anything happens you see what changes and who will be able to see what.
- **Link these names to a table here** makes a second field: a link to a table of your own base, which can also be a new one. It never changes the other base.

## How a link follows names

Each name is linked to the record whose first field says exactly the same. If you want, missing records are made. When the names change in the other base, the link follows.

- Links that you add stay. Links that you take away don't come back.
- If several records have the same name, it is not linked.
- A record that the sync made gets the new name if it changes in the source. Your own records keep theirs.
- A record that you delete is not made again.

Everybody who can open that table sees the names in it. With **Stop following the names** the field becomes an ordinary link and keeps all it has.

## Links of your own

**Add a link to another table** is in the menu of each field of the copy. Such a link belongs to your base, and you can use it in lookups and rollups.
