# 017 Interfaces and forms

Rights are in decision 002: a page opens exactly its table, filter, fields and actions. This is how requests reach a page, and what forms do.

**The door is part of the request.** The usual routes for records (query, list, read, create, change, delete, history, restore, comments, reactions, reading and adding files, exports, clicks on button fields) take `?page=…&item=…&draft=1`. Then guard and gate ask for the rights through that page. Without it a request comes through the base, which is closed for whoever only has the interface. So whoever forgets the door sees nothing, never too much. A route says `doors: true` when it takes one; every other route refuses it. That way grid, record window, comments and previews are the same code on a page as in a table. API tokens have no doors: they work in bases.

**A saved filter, sort or search of a person** goes through the gate as in a table and can only use fields that are shown. The conditions of the page itself are added by the server and never come from the request.

**Live updates** name a door for each watched table. The gate for messages is built with it, so nobody hears of a record they don't see on the page.

**Draft and published.** A page is changed in its draft, saved by itself with a revision, and undone while it is open. Readers see only what was published. Publishing needs, on each table, every right that the page gives: reading all its fields and all its records (no rule for records may limit the publisher), and creating, changing, deleting, commenting as far as the page allows it. Buttons on a page start automations of this base that begin with a button; whoever publishes needs `record.update` on the table, since that is what clicking a button field needs.

**Kinds of pages.** List (grid, kanban, calendar, gallery), record, dashboard (numbers, charts, lists, texts), form, overview. Every page can say what it is for. A list opens its record page in a window over the list, which is also an address. Numbers and charts are worked out on the server from the page's own settings; a request only says which item, and which filter the reader chose. Dates are put together by day to year in the time zone of the base.

**A deleted field or table** doesn't break a page: what needs it is left out or shows one sentence, and the builder sees what and where. A filter that lost a field matches nothing. It never becomes wider.

**Someone with an interface only** finds it in the list of workspaces, without the name of a table. Since 032 they aren't told the name of the base either; others see it above the interface. In comments they can mention people who wrote in the same thread. They don't get lists of people. A notification leads to the page.

## Forms

A form is a view of a table or a page. There are three ways in, and one renderer: people of the base, people of the interface, and anybody with a link.

**The server decides what was asked.** It goes through the questions in order, works out each condition with the answers so far, drops answers to questions that weren't asked, refuses fields that aren't in the form, and then checks what is required. A condition can only use earlier questions, so there is one order and no circle. Fields that the builder fills in without asking are written by the server; people by link never learn that they exist.

**Default values of fields.** A question without a suggested answer begins with the default value of its field; by link with the one from the moment of publishing. A question that is left empty, or isn't asked because of its condition, stays empty in the record. A field that isn't in the form gets its default value, and nobody who fills it in is told.

**A link** is `/f#<secret>`. Browsers don't send what stands after "#", so the secret is in no log on the way. It is sent in the body and stored as a hash. The link shows a copy from the moment it was published. If a field of the copy is gone or has another type, the question is left out, or the form is closed if it was required. Links have a name, can be switched off, end at a time or after a number of answers.

What a link gives: the questions, options of select fields, names of records that the builder's filter offers (search from two letters, at most 20; a filter without conditions offers all, and one more field can stand beside the name, see 037), its look, and "thank you". No IDs of new records, no counts, no names of people, table or base. Fields for people aren't offered by link. A closed link gives one answer, whether it is unknown, off, over, full or its form is gone.

**Names of people** stand on a page only in its fields and in comments. Who else changed the record, reacted, resolved or assigned something is “someone” for a person with an interface only (`namedBeside`). So clients of the same agency don't learn of each other or of its staff.

**Searching records for a form** has a route of its own for people too, because someone with an interface only can't query the linked table. It offers what the builder's filter lets through and the person may see.

**Against robots** without an outside service: a field that no person sees, a shortest time between opening and sending (signed by the server), and limits by address and by link, which are settings. A robot gets the same answers as everybody, only nothing is saved. This stops simple ones only. Whoever has the link can use up its limit for an hour; other links go on.

**Files by link** wait until the form is sent, are only good for this link and this field, and are deleted after a day. Together they have a limit, so that strangers can't fill the disk.

**Sent twice** (double click, bad connection): each form has a key, and the same key gives the same answer without a second record.
