# 002 Access rules

**Nothing is allowed unless a rule allows it.** An answer always comes with its reasons, so "view as this user" can show them.

## Roles

1. Collect the user's grants, their own and those of their groups, per level: workspace, base, table or interface.
2. Take the lowest level that has any grant. It replaces the levels above.
3. Several grants on that level: the highest rank applies.
4. "No access" given directly to the user wins on its level and against every group grant on a lower level. Only a role given directly to the same user on a lower level replaces it.

Point 4 is our reading of "No access given directly to a user always wins". Without the exception an admin could not open one base for someone who is shut out of the workspace.

Two custom roles of the same rank on one level: the permissions of both apply.

**Whoever has `access.manage` on a workspace can always list, give and take roles and separate permissions on everything in it**, whatever a lower level says about them. Otherwise the Owner of a base could lock the Owner of the workspace out, or a group with "Viewer" could, and nobody could undo it. They are measured by what they have on the workspace. This right opens no records and no fields: "No access" still counts for reading until they change it. Field and record rules need `access.manage` on the base and the table itself.

**Giving and taking roles and separate permissions needs `access.manage` on the base or the workspace**, also for a role on a single table or interface. Whoever manages access on a table or interface only can't hand out anything there.

Someone who manages a base but is limited on one of its tables can't give or take anything on that table.

A custom role can't have the name of a built-in one.

## Separate permissions

Export, API tokens, automations, scripts, extensions, forms by link. Of the built-in roles only Owner has them. They are granted per user or group inside a workspace, base, table or interface, and work only where the user also has a role other than "No access". Custom roles can include them.

**Scripts are apart from automations** (`script.edit`, decision 016), because a script can send what it reads anywhere. Whoever has only `automation.edit` can save, move, test, publish, switch and delete an automation with a script in it, as long as each script in the new draft is already in the stored one, under the same ID and with the same code, inputs, secrets and outputs. Only its description may change. The server compares, and a step that gets a new ID is a new script, so a copy needs the right too. `script.edit` alone opens no automation. It does open the names of the secrets that are shared with the person. A script with a secret asks for more: only somebody who may use the secret can change it, test it or publish the change (decision 024).

**Extensions belong to a workspace** (`extension.edit`, decision 021), so only a grant on the workspace counts. On a base it does nothing: what somebody writes runs in every base there. Owners of a workspace have it, Owners of a base don't.

`users.manage` and `settings.manage` are different. They apply to the whole installation and no role contains them. The first admin has both and can give them to others. They are separate, because settings include the read limits and how long trash and history are kept.

## Nobody hands out more than they have

One check, `exceeds` in the access service, covers everything that can give rights: grants and replacing them, adding to groups, invites with groups, custom roles, reset links, restoring and removing accounts, removing a second factor.

"More" means one of two things for anyone affected:
- a permission in a scope where the acting user lacks it, or
- a change in which field or record rules apply, in a base where the acting user lacks `access.manage`. Otherwise a user manager could join the group that may see salaries.
- joining a group with which a secret for scripts is shared that the acting user may not use, also if they have `access.manage` (decision 024).

**Stopping an account is free**, so that any user manager can stop a stolen one: suspend, end sessions, remove from a group. Exceptions: the last Owner of a workspace, the last holder of an installation permission, and leaving a group whose rule limits the person, because that would give them more. A workspace in the trash keeps its last Owner too, because it can be restored.

Three things that look like it are not free:
- **Taking a role or a separate permission away**, or permissions out of a custom role, needs those rights oneself. Otherwise someone who manages access in a small way could demote the Owner.
- **Adding to a group** is refused if its role takes rights from the person that the acting user lacks. The lowest level wins, so "Viewer" on a base takes the rights of an Owner.
- **Removing an account** can't be undone, so it needs all rights of the person, like restoring. It is also refused if it would show colleagues more, through a rule about "someone in my groups".

If only an Owner themselves could reset their password, a one-time code printed on the server machine does it, as with the first admin. Commands there also restore a suspended account and remove a second factor.

## When a session ends

**Less ends it at once, more doesn't.** Changed on 2026-12-27; before that every other role signed people out, also a better one.

- Every request reads the rights of that moment, and open screens are told and load again. So the end of a session is not what makes a change count. It is a second lock: whatever an open page still shows or holds is gone, also if one connection missed the news. That is worth something when rights are taken, and nothing when they are given. There it only cost people their work, and nobody told them why.
- "Less" is worked out by the same code that decides about rights, before and after, for each person behind the user or group: a permission in any place with a grant, a field that is less open, a record rule that shows fewer. A better role to which a rule applies is less. When two filters differ nobody can say, so that counts as less (`packages/server/src/access/outcome.ts`).
- Everything that belongs to the account ends its sessions as before, in both directions: groups, permissions for the installation, password, second factor, status. With users or settings one person can do harm to everybody, so whoever gets that begins anew.
- A stolen session doesn't get far with new rights: giving rights, deleting for good, tokens and exports ask for the password again after ten minutes.
- Rules for fields and records end no session, as before.

**Whoever gets something is told** in their notifications: who gave it, which role or right, and where. As with every notification only IDs are stored. The entry is there while the person has that grant and can open the place, the giver has a name only if the person may know them, and whoever has an interface only isn't told the name of the base behind it.

## Fields and records

- Rules can name a user, a group, a role or everyone. Through a page, the role on the interface counts as the role.
- Field rules: several that apply to a user: the most open one. None: editable, as far as the role allows.
- Record rules say "all", "none" or a filter. A user sees records that match at least one rule that applies to them. No rule applies: all records.
- To protect a field or table for good, start with a rule for everyone ("hidden", "none") and open it for some. Roles and groups created later are then covered. The rule editor suggests this order.
- A rule whose field was deleted matches nothing. It never becomes wider. The same goes for "is not" with a value the field can't have any more, because it got another type or lost an option; filters of pages and forms work the same way, and whoever changes the field is told. Changing or deleting a field that a record rule reads, directly or through formulas, needs `access.manage`.
- **Default values.** A new record gets them in every field that wasn't sent, also in fields that the maker can't see or change: whoever chose the value decided it for all new records. Only people with `schema.manage` who see the field are told it. A ZIP file of a base holds them too, like its automations: it is the whole base, for whoever manages access, sees everything in it and may export. Changing one writes into records of others, so it needs the right to edit the field, and `access.manage` if a record rule reads it. A record that its maker could not see because of a default value is refused, with the same words as always. So someone who may create records can learn that a hidden value keeps them from it, but not which one.
- Owners and people with `access.manage` are not limited by field and record rules: they could change them, or, on a single table, were made its Owner on purpose. Through a page this is so only for someone with `access.manage` on the base and on the table shown. An Owner of the interface alone is bound by the rules, and so is an Owner of the base who is limited on that table.

## Hidden values stay hidden

- A field someone can't read can't be used by them in filters, sorts, groups, colours, search or counts.
- A shared view that uses such a field is refused for them, with the message that the view needs a field they can't see. Someone who can read the field can switch on "may reveal" for the view; then it works for all. In both cases the conditions, sorts and colours on that field are left out of what the server sends, and the person can't save the view.
- **Builders are bound too.** Whoever saves a formula, lookup, rollup, page, form or shared view must be able to read every field and table it draws on. This also counts when they change an existing one, whatever they change about it, even the name. Rollups, counts and formulas on them cover all records, so someone whom a record rule limits on the source table can't save one that draws on it.
- **A stored result is checked whenever something below it changes**, not only when it is saved itself: another type or formula of a field it reads, another naming field of a linked table, a field or table that comes back from the trash. What counts is what a field is saved to read, not what works at the moment: a formula can be broken because a field is in the trash or stands on a circle, and come back to life later. The conditions of a lookup count too, and results the person can't see, because a lookup elsewhere may show them. So a builder with limits may be unable to change or restore a field because a formula, rollup or count of someone else reads it across a link. Someone who sees everything can, and is warned.
- A lookup only becomes another type, and a link only text or a link to one record, if the person sees all the records and names behind it. Otherwise hidden values would be written down, or a visible link would give way to a hidden one.
- A condition on a hidden field stays hidden when the field is in the trash. After that nobody knows any more whether it was hidden, so only people who manage access see it.
- The field on the other side of a link has the name of the table it comes from, also for people who can't open that table. Whoever makes the link is told so.
- Names of tables and fields are there once in their place, because scripts and imports find them by name. Someone who builds can therefore find out that a name is taken by something they can't see, and nothing else about it.
- When a computed field draws on something that some of its readers can't see, its creator is warned.
- Links: a user sees only linked records they can see, and their name only if the primary field is readable. Filters, sorts and search on a link use the same reduced list. When they save a link cell, links to hidden records stay. New links and converted text only find visible records. If a field takes one link and holds a hidden one, saving is refused with "this field is already used". That small hint is better than overwriting the link.
- **A field rule on one side of a link protects both sides.** If a rule makes the other side read-only or hidden for someone, this side is at most read-only for them. So whoever hides the other side only to tidy up also stops these people from linking here; hiding it in the view does no such thing. The role on the other table doesn't matter: an Editor of Tasks who is a Viewer of Clients links tasks to clients.
- People can only be found and newly chosen in a user field by someone who may know them: the same people as in the list to choose from. Whoever is in the cell already may stay. Someone with an interface only knows themselves.
- Lookups leave out items from hidden records, also in filters, sorts and search. Rollups, counts and formulas are stored once and cover all records; the warning says so.
- A "last modified" field that watches a link is stored once, too, so making one needs sight of all records behind the link. The general time of the last change can still tell that something hidden changed; that is accepted.
- The history of a lookup begins anew for people with limits, and for everyone else, when its settings change or those of a field it reads. Older values don't say where they came from.
- Hidden and missing look the same: `notFound`.

## Special cases

- Creating a record that the creator couldn't see afterwards is refused. A form is the exception: it takes records in, and whoever sends it only hears that it arrived. Changing one so that it leaves the user's own view is allowed, because handing work over needs it.
- "Update or create" matches only visible records and readable fields. A hidden match counts as no match, so a second record is created. Refusing would reveal the hidden one, changing it would damage it. An automation has full rights and doesn't have this problem.
- Without the export permission every record in any answer counts towards one budget per user. Tokens have a small one, the app a large one. This slows copying down; it does not prevent it.
- An interface page opens exactly its table, filter, fields and actions. Field and record rules apply on top. Links to other pages work only within the interface. Drafts need `interface.edit`, and show only fields and records that the person can also read through the base: publishing is the decision to show more, and nobody has made it yet. The same holds for writing: in a draft nobody can create, change, delete, comment or export more than through the base.
- **Whoever publishes a page needs, on each of its tables, every right the page gives.** Otherwise a page would be a way to hand out more than one has.
- A page may filter or sort by a field its readers can't see, if the field is in the page's list as "not shown". Publishing the page is the decision to allow that, and the builder says so. A person's own filters only take fields that are shown.
- Names of linked records are shown on a page even without a role on the linked table. The builder decides that by adding the link field. If the person does have rules on the linked table, those apply.
- People with interface access only are not listed to each other.
- A form by link is a copy from the moment it was published. Later changes reach the public only when someone with `form.publishLink` publishes again. It goes on if whoever published it loses the right. Whoever has `access.manage` sees all links of a base and can switch them off.
- "View as this user" is limited to one base, reads only, and is written to the audit log. So is looking at an interface as somebody who is still to get it (decision 032).
- A token has the rights of its owner, limited to its bases and to read or write, or to single tables with rights for each (decision 026). A suspended owner means no rights, and it stops in a base where the owner no longer has `token.create`. If a second factor is required for everyone, the tokens of a person who has none stop until it is set up, as everything else does for that person. Otherwise an old token would be the way around the new rule.
- A token writes scripts only if it was made for that, by somebody with `script.edit` (decision 016). It still has no way to secrets. No token writes extensions, because a token is made for some bases and an extension runs in all of the workspace. A request through `/mcp` has the rights of its token, less what an admin has switched off (decision 019).
- Resetting a password by link ends everything that opens the account or another one later: sessions, tokens, known browsers, and the invites and reset links the person made. Changing it ends the other sessions, and the rest too if the person says so (`removeAccess`).
- Automations have full rights in their base and none outside it.
