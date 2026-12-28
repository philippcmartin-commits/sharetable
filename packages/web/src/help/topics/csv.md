# Importing CSV files

Beside the tables of a base, the plus offers **From a CSV file**. The import makes a new table. To add records to an existing table, take **Import a CSV file** in its menu and say which field gets which column.

The dialog shows the file, the separator (found by itself from the first rows: comma, semicolon, tab or pipe), and whether the first row holds the names. For every column you set the name and the type; a type is suggested from all its values. Digits in groups, such as 192.168.100.200, stay text unless something shows that they are amounts. Where the values don't say whether the day or the month stands first, you can choose. If nothing tells whether 52.520 is a bit more than 52 or 52 thousand, you have to say it first.

An Excel file is no CSV file: in Excel choose "Save as" and the type "CSV UTF-8", once for each sheet.

The preview shows the first 20 rows as the server will read them, and marks values that do not fit their column. If a quotation mark is missing in the file or characters can't be read, that is said above.

**Import** runs in batches, with a progress bar and **Stop**. Rows that the server refuses are not lost: at the end there is a report of why each was left out, and a CSV download of them. It also says which values are not quite as in the file, such as very long numbers.

An import can't be undone in one step. Whoever may take snapshots of the base is offered one before an import into a table that exists. See *Snapshots and backups*.
