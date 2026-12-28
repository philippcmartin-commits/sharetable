# What uses a field

Before you change or delete a field, you may want to know what hangs on it. **Show dependencies** in the menu of a column opens a list beside the table. The dialogs **Change field** and **Delete field** have the same button.

## The two halves

- **Used by:** other fields, views and forms that filter, sort or group by the field, pages of interfaces, automations with each step, syncs, extensions and access rules. A view that only shows the field as a column isn't listed.
- **Uses:** what the field is made of, for example the fields in its formula, or the field in another base that a sync copies.

Each line says what the thing does with the field, and its name leads there. Pages and automations say whether it is in the published version, in the draft or in both.

A line with an arrow in front can be opened further. So you follow a field step by step, also into other tables. If a way leads back to a field that stands further up already, the circle ends there.

The list stays open while you go to another view, and it follows what others change.

## Sure and maybe

A script can name a field in quotes, and the same word can mean something else there. Such an automation stands apart, under **May use it**. Everything else is sure.

Programs outside of the app that read your base can't be known here. That is why the list never says that nothing uses a field, only that nothing you can see does.

## Who sees what

Everybody who sees a field can open its list, and finds there only what they could open anyway. Whoever may change the field also reads that something they can't see uses it, but not what it is. Then ask somebody who manages the access to the base.

If you delete a field anyway, it goes to the trash, and you can restore it for a while.
