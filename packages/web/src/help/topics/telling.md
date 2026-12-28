# Messages from automations

Two steps of an automation tell people something. They stand in the list of steps, and their texts can take values from the steps before them.

## Notify people

**Notify people** puts a message into the notifications of people who can open this base, with a link to the record. You choose people and groups by name, or take them from a field for people. Each of them reads only the values that they may see; the others become "…". Whoever has turned notifications off gets nothing.

## Send an email

**Send an email** goes to any address, once an admin has entered a mail server. Several addresses have a comma between them; a value from a record is always exactly one. In the text, bold words, lists and links work as in comments, and values stay as they are. The email always comes from the address of the installation, with the name of the automation, and everybody who gets it sees the others.

An email leaves the installation, so this step needs a right of its own, **Send emails**. Without it you can read such a step, but not change it, and not publish an automation with it.

## Trying it, and limits

A test shows the email and sends nothing. **Send to me** sends it to your own address. The history says who got an email, and whether it arrived at the mail server.

An admin sets how many people one email may go to, how many emails an automation may send in an hour, and how many the whole installation may send in a day. Beyond that nothing is sent, and the run fails and says so. An automation that writes to an address out of a form with a link lets strangers cause emails to any address they enter. All of these together may use at most half of the emails that are allowed in a day, so that the other automations can still send theirs.
