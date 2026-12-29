# Fields

A field is a column of a table: one piece of every record. New fields are made with the head of a column (**Insert to the left**, **Insert to the right**) or with **New field** in the menu of the table.

The types:

- Text and numbers: **Text**, **Long text**, **Number**, **Currency**, **Percent**, **Duration**, **Rating**, **Checkbox**.
- Choices: **Single choice**, **Several choices**.
- Moments: **Date**, **Date and time**. See *Time zones*.
- People: **Person**, **People**.
- Files and links: **Files**, **Web address**, **Email**, **Phone**.
- To other tables: **Link to records**, **Lookup**, **Rollup**, **Count**. See *Linked records*.
- Worked out: **Formula**, **Automatic number**, **Button**, **Created at**, **Changed at**, **Created by**, **Changed by**.

You cannot type into a field that is worked out: the server makes its value, from the record or from other fields.

## Changing a field

**Change field** opens the settings of a field: name, description, type and what belongs to the type, such as the options of a choice or the steps of a number.

Changing the type can empty cells. The server refuses a change that would take values away, and the app shows you first what would be lost. Whoever may take snapshots of the base can take one right there. Nothing is lost without your yes.

## Default value

Under **Default value** you say what a new record has in this field at the start: a text, a number, a choice, **The day the record is made**, **Whoever makes the record**. Links, files and fields that are worked out have none. Records that are there stay as they are.

It counts wherever a record is made: in the app, by a form, an automation, a script or a program. What is chosen for the new record goes first, for example the stack of a board or the filter of the view. A cell that was left empty on purpose stays empty.

The value is also written for people who can't see the field. They are not told. If the type changes or an option goes, a value that no longer fits is dropped, and you read that before you save.

## More

A column menu also offers **Change description**, **Duplicate with values** and without (see *Copying tables and fields*), **Hide** and **Delete field**. The first field of a table names the records; it always comes first and cannot be deleted or hidden.
