# Buttons and conditions

## What a click does

A button is a field of a table, or a part of a page in an interface. In its settings, **A click** says what happens:

- it starts an automation that begins with **When a button is clicked**, with the record of the button;
- it **opens an address** that a formula works out for each record;
- on a page it also **opens a page of this interface**. A page for one record opens with the record of the button.

A formula for a search in a map: `"https://maps.example/?q=" & ENCODE_URL_COMPONENT({Town})`. The function makes spaces and signs fit for an address. The result has to begin with `https://`, `http://`, `mailto:` or `tel:`, and a web address can't have a name with an @ before the server. Where the formula gives nothing, the button is grey.

Whoever sees the button can read its address, with everything that the formula puts into it. So name no field there that they shouldn't know. Buttons of a page do nothing in the builder, and people who come by a link get none.

## Show a field only if

In the window of a record, a field can depend on others: a reason only if the state is "Cancelled", for example. The filter button beside a field opens its conditions. In a base it stands under **Fields** of a view and counts for that view. On a page it stands in the list of its fields.

The window follows at once while somebody writes. A field that somebody is in stays until they leave it.

This is about looks and protects nothing. The column in the grid stays, and whoever may read the field finds its value elsewhere. To keep a field from people, use a rule, see *Who may do what*. Only people who come by a link don't get the value at all.
