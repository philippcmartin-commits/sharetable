# 034 Changing something by link

Builds on 002 (rights), 017 (forms by link) and 031 (links to look at an interface). Whoever has a link can also write into tables, without an account, if somebody allowed exactly that.

## What a link can do

**Two switches of the link**, "may change" and "may delete", both off at first and for every link of before. **A third of the installation**, also off at first, beside the one that allows links at all. While it is off, links that may change something only show their pages; switched on again they are what they were. The trial before a link is made never writes.

**The rights come from the access service.** The actor `viewLink` gets, at the door of one page, what this page allows a reader with a role, cut by the switches and by the rules for everyone. The handlers find the page and the record and decide nothing. One request changes one record.

**Never by link, whatever the page says:** fields with people, files and buttons, comments, new options, records in linked tables, bringing back from the trash, exports, scripts, and everything on a page with an extension.

**Sharing tables in one step** makes an ordinary interface: for each table a list and a page for one record, published, with a link, all in one transaction. The same functions check the same rights as if somebody had built it by hand. The look before makes all of it, describes it and takes it back. What is new later isn't on the pages, so it isn't shared. A view gives its filter, order and look; levels by fields that weren't chosen are left out, and a filter by such a field stays without showing it. A view that shows each person their own can't be shared. A link field can be changed only if its table is shared in the same step.

## Who opens it, and what for

Switching on either right needs the password again, `interface.share` and every right that publishing the page needs, with those to write. Whoever keeps the link open needs them at every request (031). Switching off needs none of it.

**The fingerprint of 031 has a second part for links that may change something**: which fields can be filled in, their type, which records a link field offers, creating and deleting, and which records the page lets through: its filter, the rules for everyone, and every formula behind them. Links that only show keep theirs as it was, so an update closes none. More to write is never a yes by itself, not even from somebody who may share: the page is left out until it is confirmed with the password. Less to write moves along if whoever takes it away may share.

## Threats, and what was decided

| Threat | Decision |
|---|---|
| **The link gets around** | It is a key, and the window says so. A password, an end (90 days at first), switching off at once, and no more than the pages |
| **Robots and flooding** | Every try counts, also a refused one: 1000 changes for a link and 200 for an address within an hour, both settings. Beyond that a plain sentence and 429. A request has at most 64 kB, a text 20,000 characters, a list 100 entries. Emails because of strangers get half of what a day allows, also behind a sync |
| **Scripts in texts and addresses** | Stored as the text they are. The app draws rich text without HTML and opens only known kinds of addresses, whoever wrote them |
| **Guessing IDs** | A record outside the filter, one in the trash, one in another table and one that never was give the same answer. So do a hidden field and one that never was |
| **Switched off while somebody writes** | Link, page, keeper and rights are asked again in the same turn that writes, after everything that waits |
| **Two at once** | A change names the version it is based on. It is encrypted for this link and this record and different at each reading, so nobody reads from it how often something hidden changed. If the same field was changed, nothing is written and the person chooses. If another one was, it goes through |
| **Links between tables as an oracle** | Only records that the page offers, found from two letters on, at most 20, with a limit for searches. A hidden, a taken and a missing record get the same answer, and none is taken away from another. What is hidden in a cell stays there. A field for one record stays closed if a rule for everyone hides records behind it, because "taken" would tell of them |
| **Errors as an oracle** | There are no unique fields. An error names only what the person sent |
| **A page that later allows more** | Left out until confirmed, see above |
| **Out of the trash or a backup** | As in 031: off after a backup, and off if somebody without the right brings the page back |
| **Tokens, programs with an AI, automations** | Can't list, make or change links |

## Who did it

The history and notifications say "Somebody with the link" and its name to people of the base, and "someone" to people with an interface only. Automations start as after a form by link. Undoing in the history works as for every change, and what a stranger deletes is in the trash.

## What stays

- **All options of a field that can be filled in are readable**, also those that no visible record has. The window says so.
- **An offered record that the search doesn't find** is probably linked elsewhere already.
- **Whoever can choose a link reads what lookups and formulas make of the chosen record.** The look before names these fields.
- **A changed record can leave the page.** Whoever changed it is told, and so learns something of the filter.
- **Deleting asks for no version.** It ends in the trash, where nothing is lost.
- **A request that is sent again after the connection broke can create a second record.** Forms have a key against that, this has none yet.
