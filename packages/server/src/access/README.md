# access

Who may do what. The rules in words are in `docs/decisions/002-access-rules.md`; the types are in `packages/shared/src/access`. Start at `service.ts`.

| File | Job |
|---|---|
| `service.ts` | `createAccessService`: `can`, `canInTrash`, `canGrant`, `table`, `exceeds`, `explain`, `createGate`, `createGates` |
| `who.ts` | Turns an actor into a person and what cuts their rights: token, "view as", automation, system |
| `role.ts` | Pure: which grants decide in one place |
| `sight.ts` | Pure: which fields and records the rules leave |
| `decide.ts` | One permission in one place, with reasons; who may give and take there (`grantRightsIn`) |
| `table.ts` | `TableAccess` through the base or a page |
| `page.ts` | What a page opens |
| `covers.ts` | What somebody sees of each table behind an interface, for whoever shares it |
| `clients.ts` | Everybody who has an interface through a role on it, and whether they have anything else in the base |
| `opening.ts` | The one check whether a change opens a table to people outside without a rule (decision 032) |
| `links.ts` | What is seen of a linked table |
| `gate.ts` | The `Gate` for one request, and gates for many people at one moment |
| `exceeds.ts` | What a change gives or takes beyond the actor's own rights |
| `change.ts` | Everyone affected, before and after a change |
| `ruleChange.ts` | Whether a change alters what rules do for someone |
| `outcome.ts` | Who gains and who loses something by a change |
| `news.ts` | Roles and permissions somebody was given, for their inbox |
| `explain.ts` | "Why can this person do that" |
| `people.ts` | Which people someone may know: for lists to choose from and for `Gate.mayName`. How many people have a role in a base |
| `holders.ts` | `keepingHolders`: the last Owner and the last holder of an installation permission stay |
| `reader.ts` | Reads everything once per request |
| `powers.ts` | What somebody could do great harm with, anywhere: people, settings, Owner, access. For who gets in how |
| `owners.ts` | Who is Owner of a base right now, for whoever has to tell them something |
| `restored.ts` | `limitRestored`: a restored base opens nothing that is closed in the old one |
| `changes` | Giving and taking roles, permissions and rules |

## Rules for this folder

- What can't be read, isn't known or doesn't exist is closed: an unknown role has no permissions, a broken filter matches nothing, a broken page opens nothing.
- A `Reader`, `Who` or `Gate` lives for one request. Rights that somebody else changed count at the next one. The gates of one `createGates` share a `Reader`: only for work without a break, inside one transaction.
- `can` and `table` ignore everything in the trash. `exceeds` counts it, because restoring would bring the rights to life.
- `exceeds` must be asked before the change is written, and once with all changes of an operation. Asked for each of a thousand members, it would read everything a thousand times.
- `canInTrash` is only for restoring and deleting for good. Everything else asks `can`.
- `canGrant` is only for giving, taking and listing roles and separate permissions. It says nothing about reading, and rules need `can` with `access.manage`.

## How we read decision 002 where it leaves room

- **"No access" given directly:** from its level down only roles given directly to the person count. Group grants stay out even below a direct role that opens a place again.
- **Not limited by rules** is who has `access.manage` on the table or, through a page, on both the base and the table (`unboundOnPages`). Managing access on the interface doesn't count, because it can't change the rules. A token and "view as" show what that person sees, so they keep this even though they can't manage access.
- **Read tokens** keep `record.read` and `export`. No route lets a token export; the permission only decides the read budget.
- **Tokens for chosen tables** (decision 026) are cut in `who.ts`: `limit` refuses the rest of the base, `chosen` says which rights a table has. `table.ts` adds what no permission says: no comments, no files, adding without reading.
- **View as** also needs `access.manage` on the table itself, for admins who are limited on one table. This counts through pages and for linked tables too.
- **System:** each reason has a fixed list in `who.ts`. None includes roles, rules, tokens or the installation.

## Pages

- Rights are the page's own actions, cut by the role on the interface: a Viewer can't edit an editable field.
- "Not shown" fields are `hidden` in `fields` and listed in `doorFields`. Only the page's own sort, grouping and measures may use those. A shown field that a rule hides is `hidden` and no door field, so the page can't sort by it for this person. In a draft, a rule that hides the field also removes it from `doorFields`, because nobody has decided to publish it yet. For the same reason a draft opens only what the person can also read through the base, and allows no action and no change of a field that the base does not allow them.
- A dashboard can use one table several times. `Door.item` picks one item. Without it, only what all of them allow is open and all filters apply together. Adding them up would show the fields of one item for the records of another.
- `doorButtons` are the buttons of a page that open an address. Neither a draft nor a link for strangers has any. `doorActs` is what other buttons do with a record: they write fields that the page itself may only show, as far as the role and the rules of the person allow it.
- `doorSort` is the order of the page, for requests that name none. A shown field that a rule hides from this person is left out of it. Several parts at once have none.
- Linked names are only given for tables that the page's link and lookup fields lead to. Rules for everyone on the linked table count as rules of the person.
- **Somebody with a link that may change something** gets on its pages what the page allows, cut by both switches of the link and that of the installation, and by the rules for everyone. `NEVER_BY_LINK` stays closed whatever the page says (decision 034).
- `linkChoices`: which records a link field of the page may be given in addition. Without a condition none. In a draft also none if the condition reads a field that the person can't read. A form decides by itself, so it has no entry there.
- A form page has `record.create` and no reading. See decision 017.

## Known limits

- The filter of a page may say "someone in my groups". Adding a member to a group then changes what this page shows, and `exceeds` does not notice. It does notice the same in record rules.
- The lowest level wins, also for the actor. An Owner of a base whose group gets "Viewer" on it is a Viewer there and can't undo it alone. Someone with `access.manage` on the workspace can.
- A draft filter that somebody else has saved may use a field the person can't read. The draft then shows fewer records, without saying why.
