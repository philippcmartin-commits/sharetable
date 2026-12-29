# Forms

A form is a view of a table of the type **Form**. Every answer becomes a field of a new record. People of the base fill it in inside the app; it can also be a page of an interface, or be opened by anybody with a link.

## Building

A form view has three modes: **Build**, **Look at it** and **Fill in**. In **Build** you put the questions in an order, write the texts around them, and set what is required. A question can be shown or hidden by conditions, but a condition can only use answers that were given before it.

A question begins with its **Suggested answer**, or else with the default value of the field. Fields that are not in the form get their default value too.

Fields that the builder fills in without asking are written by the server. People who fill in by link never learn that they exist.

A question for linked records asks: **Which records may be chosen?** Without an answer it is left out by link and on pages. **Shown beside the name** adds a field that tells records with the same name apart, and everybody who fills in can read it.

## The link

The button **Links** opens **Links to this form**. **New link** makes an address that works without an account. Whoever has it sees the questions, the choices in them and "thank you", and nothing else: no names of people, table or base. Fields for people are never asked by link.

A link shows the form, with its look, as it was when it was published. After changes it says so, and **Publish again** brings the new version to everybody with the same address. A link has a name, can be switched off and on again, and gets an end and a number of answers with **End and number of answers**. **Delete** stops the address for good; the answers that came in stay in the table.

Against robots there are limits by address and by link, a field that no person sees, and a shortest time between opening and sending. A file that somebody adds but never sends is deleted after a day. If answers start an automation that sends an email to an address from the form, strangers decide who gets it: write it so that it harms nobody who never asked for it.
