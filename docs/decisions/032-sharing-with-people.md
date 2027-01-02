# 032 Sharing an interface with people and clients

The first part of 031, as it was built. Rights are those of 002, invites those of 028.

## People

**"Share" stands in the head of an interface** for whoever has `access.manage` on the base. A new account also needs `users.manage`. Who has only the first can give a role to people they can already choose, and reads who manages people. An email address is refused before anything is looked up, with the same words for a known and an unknown one, so nobody learns who has an account.

**An invite carries the role on one interface, and groups.** When it is accepted, account, role and groups come in one transaction. Whoever invited is measured again when the link is opened, when it is mailed and when it is accepted: if they may not give the role any more, or it opens nothing any more, the invite is closed. Otherwise an invite would outlive the right it came from. One open invite for each address, and one interface for each invite.

**An account that is there by now takes the invite as well.** If signing in with a provider makes an account (027) for an address with an open invite, the account gets role and groups in the same transaction and the invite is used up. That needs the word of the provider that this very address is confirmed (`email_verified`). An admin saying that a provider confirms every address is enough for an account, but not for this: the invite then stays open. Its link works for whoever is signed in with the same address, or signs in with it, and only after they pressed a button. Whoever holds the link learns that this address has an account, and nothing more. The inviter is measured again as ever, this time with what the account has already. If the person has another role on this interface, or anything else in the base while the invite is for a client, it is refused and stays open.

**Never more than by hand.** The invite goes through the same check as giving the role in the list (`exceeds`).

## Clients

**The role of a client belongs to a group, and so do the limits.** The person gets neither directly. So nobody is left with the role and without the limit: whoever leaves the group has nothing. The limits are ordinary rules for records of this group (002), shown on the page "Access".

**No rule means all records, so silence would be a leak.** For each table behind the published pages the window asks what the client sees. The server refuses as long as a table would be open that the request doesn't name as open. "Behind the pages" includes tables of which only names appear in links. What the window says about each table is worked out by the code that answers requests, for a person with this role in this group, together with every rule that exists. So a limit that another rule defeats is said to be open.

**Rules are added up, so a new one can open something.** Refused are:

- a group that can open the base itself, or has another role on this interface,
- a second limit for a table on which the group has one,
- a new limit for a group in which somebody is already limited on that table by another rule: they would see more,
- somebody who already has anything else in the base: that would count beside the limits.

People in the group who had no rule see less afterwards. The window says how many.

**What a limit doesn't cover is said:** formulas, rollups and counts are worked out from all records (002). The window names such fields.

## Nothing opens later without a word

Whoever has only an interface may see all records of a table as soon as no rule limits them. So a limit that is complete today can have a hole tomorrow. **One check stands around every change that could do that** (`packages/server/src/access/opening.ts`): it looks, inside the transaction, at which tables each group, person and open invite with nothing but an interface sees whole, before and after. If one is new, the change is refused with the names of the tables, unless the request names **exactly** these as open. One too many is refused too, so nobody names all of them without looking.

- This check guards what people with an account and only an interface see. Links have their own (031), because a link knows no groups: a limit here closes nothing there, and a table named as open here says no yes for strangers. The window for publishing says both at once.
- It stands in `RecordStore.structure`, through which every change of tables, fields and links goes, so a new kind of change is covered without anybody thinking of it. Publishing, bringing back pages and interfaces, and changing or removing rules use the same function. A test lists every place that writes there.
- **Publishing asks about every table of the page**, also about one that was open before. Installations from 0.2.0 have people with an interface and no rules: they keep what they have, and whoever publishes next is asked.
- The window for publishing shows who would see what, worked out by really publishing and taking it back. There a table can be limited for each group and person. The limits are saved first. Whoever doesn't manage access reads the tables, but not who it is about, and has to say that it is meant.
- Tokens and connected AI programs get the same refusal. Only `publish_page` can name tables, and its description says to ask the person before.
- A field that such a rule reads: the warnings before changing or deleting it say whose view it decides. A rule whose field is gone lets nothing through, so this closes and doesn't open.

What it doesn't ask about stands in [known limits](../known-limits.md).

## Looking before anybody has it

"Look at it as they will" makes no account, group, invite or rule. The session remembers the plan, and the access layer works with it as if it were real: same code, same answers. It reads only, is limited to this base, needs the rights that sharing needs, and is written to the audit log with IDs only. What was entered waits in the tab, and the window opens again afterwards.

## Accounts that the team sets up (2027-01-01)

With a name beside the address, the account is made at once and gets role, group and limits like any other. It has no password, and no password opens an empty one. The invite leads to it (`account_links.account_id`) and brings nothing else, so nothing is given twice. `packages/server/src/accounts/readyMade.ts` has all of it.

- **The team never chooses the password.** One that two people know proves nothing about who did something, and it would have to travel.
- **The link counts like one for a new password:** it opens whatever the account has by now. So whoever made it is measured against that each time it is used. If the account got more than they have, the link is closed.
- **With the link any provider works**, as with an ordinary invite. Without the link, one that signs people in by their address opens the account like any other. That includes a provider whose addresses an admin trusts although it doesn't confirm them: who switches that on says so for all accounts.
- The link is over for good as soon as the person came in another way, or the account was suspended or removed. An older link for a password is over once the person has moved in. Withdrawing it leaves the account, which then waits for a link for a new password.

**A second factor for clients alone** (`secondFactorOutside`) is asked of everyone who has no rights on a workspace, base or table by now and no permission for the installation. It isn't tied to groups: a group is easily forgotten, and this can't be. Off at first, because nobody may be surprised by it after an update.

## Where they land

Whoever has exactly one interface and no base gets it at once after signing in and after accepting. The list is replaced and not added to the history, so "back" never leads to an empty page. With more than one the list stays.

People from outside see the picture and the name of the interface. The server doesn't send them the name of the base or the workspace, so no screen can show it by mistake. This changes 017, where the base stood above the interface.

## Not built

- An uploaded picture. There are icons and colours. Files belong to a base, and somebody from outside would need a way of their own to this one.
- A rule for an open invite with a role of its own: there is nobody yet whom it could name. The window for publishing says how to invite them with limits instead.
