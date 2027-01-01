# Buttons and conditions

## What a click does

A button is a field of a table, or a part of a page in an interface. In its settings, **A click** says what happens:

- it starts an automation that begins with **When a button is clicked**, with the record of the button;
- it **opens an address** that a formula works out for each record;
- on a page it also **opens a page of this interface, or a form**. A page for one record opens with the record of the button;
- on a page it also **changes the record**, **copies the link of the record** or **deletes the record**.

**Make one for this button** creates the automation, switched off. A button on a dashboard only opens a page or an address.

A formula for a search in a map: `"https://maps.example/?q=" & ENCODE_URL_COMPONENT({Town})`. The result has to begin with `https://`, `http://`, `mailto:` or `tel:`. Without a result, the button is grey.

Whoever sees the button can read its address. So name no field there that they shouldn't know. Buttons of a page do nothing in the builder, and people who come by a link get none.

## Buttons that change or delete

A button that **changes the record** writes what you choose: a value, the moment of the click, whoever clicks, or nothing. It also writes into fields that readers can't change on the page otherwise.

Only people whose role allows it see such a button. A deleted record goes to the trash.

**Asks first** opens a question before anything happens. Deleting always asks. The filter button says for which records a button is there, and that counts on the server. Undo doesn't take a click back.

## Show a field only if

In the window of a record, a field can depend on others: a reason only if the state is "Cancelled". The filter button beside a field opens its conditions. In a base it stands under **Fields** of a view and counts for that view. On a page it stands in the list of its fields.

This is about looks and protects nothing. The column in the grid stays, and whoever may read the field finds its value elsewhere. To keep a field from people, use a rule, see *Who may do what*. Only people who come by a link don't get the value at all.
