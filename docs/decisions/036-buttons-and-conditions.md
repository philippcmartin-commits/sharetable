# 036 Buttons that open something, and fields with a condition

## Buttons

A button starts an automation, opens an address, or on a page opens another page of the interface. One button does one thing.

Since 0.7.0 a button of a page can also change its record, delete it or copy its link, ask before that, and be there only for some records (`packages/shared/src/model/pageButtons.ts`):

- What it writes stands in the published page. A click carries nothing but the button and the record, so nobody can write another value with it.
- It may write into fields that the page doesn't let readers change. Everything else still counts: the role on the interface needs `record.update` or `record.delete`, rules about fields and records hold, and whoever publishes needs these rights themselves. Fields filled by a sync are refused.
- The condition is checked by the server for each click. That is different from "show only if" of a field, which is about looks.
- Links to other records and attachments can't be written by a button, because the page would have to say which records somebody may reach.
- What it writes is looked at again with each click, because the field may have become another kind since. What doesn't fit any more, or names an option or a person that is gone, is refused, the button leaves the page, and the builder is told.
- A person that it writes has to be known to whoever publishes, not to whoever clicks.
- The rights and the page are read after the table is loaded, so what was taken away in that moment counts.
- Readers get no word about a button that their role or a rule keeps from them, and no address of one that isn't there for the record.
- Undo doesn't take a click back. Most people who click couldn't write the field by hand, so the undo of the browser, which writes like a hand, would fail for them. The history has the change.
- Buttons on a dashboard have no record. They open a page or an address.

**The address is worked out by a formula, not put together in the browser.** So it can use everything formulas can, and the server says what is wrong with it.

- It has to begin with https://, http://, mailto: or tel:. Anything else becomes an error in the cell and is never sent as an address, so no text in a record can become a script. A new tab knows nothing of ours (`noopener`, `noreferrer`).
- It may have no name before the server (`https://bank.example@other.example`), because it looks like the bank and leads to the other one.
- A lookup or rollup of a field that later became a button is empty. Otherwise its address would come out where nobody decided about it.
- Of a button **field** the address is stored like the result of a formula, and is read with the rights to the field. Of a button on a **page** it is worked out while reading and stored nowhere: NOW() there means the time of loading.
- The formula of a page may only use fields in the list of the page. The builder adds them unshown, and publishing names them: whoever sees the button can read what the address says.
- Readers get addresses, never formulas. Drafts have no addresses, because nobody has decided yet to show more than the person has.
- Strangers with a link get neither buttons nor addresses, also where they may change something (decision 034): what an address says about a record nobody has approved for them. Syncs, exports, filters and the search leave buttons out.

## "Show only if"

A field in the window of a record can depend on the values of others, with the conditions that forms have.

**It is a matter of looks, not of rights.** The settings say so in one sentence. The server goes on sending the value to whoever may read the field, columns of a list stay, and the API doesn't know conditions. Whoever wants to keep something from people takes a rule (decision 002).

**Where it belongs.** On a page to the field in the list of its source. In a base to the **view**, not to the table: the window of a record already follows the order and the hidden fields of the view beside it, and personal views, locks, copies and snapshots work without anything new. The price: two views need it twice.

**The browser decides**, by the values on the screen, also while somebody writes. A field that somebody is in, or that holds something unsaved, stays. Hidden fields are named nowhere in the window, not in the history either.

**The server decides if the person can't see a field in the condition.** It sends no condition then, only a mark that there is one, and for each record which fields are hidden: with the record on a page (`hides`), by a question of its own in a base (`readHiddenFields`). So the person learns one bit about a field they can't see, for records they can see. That is what somebody wanted who set the condition. Such a view can't be changed for everybody by a person who can't see all of it.

**For strangers with a link it is a right.** The server decides every condition and sends none. If it can't decide, the field is hidden. What is hidden counts as empty wherever a value is read for them (`Eyes.see`): in records, lists, filters, groups, sums, the search and files, also at an address from before. Each record names the fields that it hides, so that the window has no empty ones that nobody can fill in.

- Where they may change something, they can't write into a hidden field, and hear the same as of one that never was. The record counts as it is before the change; a new one as it would be, and otherwise it isn't made.
- The same goes for the ways around: a lookup in the same table leaves the hidden value out, and a record is neither offered nor taken in a link field if its name, or the other side of that link, is hidden. Such a link can't be taken away either.
- Conditions, and the formulas behind them, are part of what somebody said yes to (031, 034). One that hides less gives more to write, so the page is left out until it is confirmed.
- A table that is shared from a view keeps the conditions of the view.
- They see a field come and go after saving, not while they write.
- A condition on a field that they may change is theirs to fulfil. Whoever wants to keep a value from them leaves the field off the page.

**Conditions look at values**, not at whether the other field is shown, so nothing goes in circles. They know no "current user". If a field in a condition is deleted, the condition goes with it and the field is shown; to a stranger it isn't.

**Not in it:** conditions for columns, numbers, charts and extensions, and for the first field of a table.
