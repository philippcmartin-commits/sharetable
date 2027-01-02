import { z } from 'zod';
import type { RoleGrantEntry } from './access.ts';
import type { InvitesAnswer, InviteView, NewInvite } from './accounts.ts';
import { roleRefSchema, ruleFilterSchemaOrNone } from '../access/rules.ts';
import { idSchema } from '../model/ids.ts';
import type { Id } from '../model/ids.ts';
import { nameSchema } from '../model/names.ts';

/**
 * Somebody from outside, who sees only what is theirs. Role and limits belong to the group and not to the person: whoever leaves the group loses the
 * interface with it. If the role were their own, they would keep it and see everything, because no rule means no limit.
 */
const clientSchema = z.strictObject({
  group: z.union([z.strictObject({ id: idSchema('group') }), z.strictObject({ name: nameSchema(120) })]),
  /** New rules for the group. A table that already has one keeps it. "none": no record of this table. */
  limits: z.array(z.strictObject({ tableId: idSchema('table'), records: ruleFilterSchemaOrNone })).max(100),
});
const role = roleRefSchema.refine((one) => one !== 'none');
/** Tables that people from outside may see whole. Every request that opens one to them without a rule names exactly these, or it is refused with their IDs behind "open" in the path of the error. */
export const openTablesSchema = z.array(idSchema('table')).max(1000).default([]);
/** The same in an address, where nothing else fits. */
export const openInAddress = z.strictObject({ open: z.string().max(20_000).optional().transform((text) => (text ? text.split(',') : [])).pipe(z.array(idSchema('table')).max(1000)) });
/** What is planned, before anybody has it. */
export const sharePlanSchema = z.strictObject({ role, client: clientSchema.optional() });

const email = z.email().max(254).transform((value) => value.toLowerCase());
export const shareSchema = sharePlanSchema.extend({
  /** `name`: the account is set up now, and the person only chooses a password. */
  to: z.union([z.strictObject({ email, name: nameSchema(120).optional() }), z.strictObject({ userId: idSchema('user') })]),
  /** Also to the address, if there is an invite. */ byMail: z.boolean().default(false),
  /** Tables that the client may see whole. One that is open and not named here is refused, so that nobody takes it for limited. */ open: openTablesSchema,
});

/** One table that readers of an interface meet on its published pages, and what somebody sees of it. */
export interface CoveredTable {
  tableId: Id<'table'>; /** null: whoever asks can't see this table. */ name: string | null;
  sees: 'all' | 'some' | 'none';
  /** names: only through link and lookup fields of other tables. */ as: 'records' | 'names';
  /** Shown fields that are worked out from all records of other tables, whatever the rules say. Their names. */ totals: string[];
  /** The group has a rule of its own here already, or whoever asks can't make one. */ fixed: boolean;
}
interface SharedGroup { id: Id<'group'>; name: string; members: number; /** null: whoever asks doesn't know the rules of this base. */ tables: CoveredTable[] | null }
/** Somebody who can open the interface now. `grants`: the roles that decide, on it or above it. */
export interface SharedPerson { id: Id<'user'>; name: string; roles: string[]; grants: { id: Id<'grant'>; level: 'workspace' | 'base' | 'interface'; groupId: Id<'group'> | null }[] }
export interface SharingAnswer {
  people: SharedPerson[]; /** Given on the interface itself, so they can be changed and taken here. */ grants: RoleGrantEntry[];
  /** Groups with a role on the interface, and what their members see through it alone. */ groups: SharedGroup[];
  /** Everything about invites. null: whoever asks may not invite anybody. */ inviting: (Omit<InvitesAnswer, 'invites'> & { invites: InviteView[] }) | null;
  /** Names of those who may, if whoever asks may not. */ mayInvite: string[];
  /** Tables of which everybody with a link that is open sees something. No limit of a group counts there. */ byLink: Id<'table'>[];
}
/** `invite`: null if the person has an account already. They have the interface now. */
export interface Shared { invite: NewInvite | null }
/** `members`: people who are in the group already. `limited`: how many of them will see less than now. */
export interface PlanAnswer { tables: CoveredTable[]; members: number; limited: number }

/** A group, a person or an open invite that has an interface and nothing else in the base, and what they would see of the tables of one page. */
export interface PublishClient {
  kind: 'group' | 'person' | 'invite'; id: Id<'group'> | Id<'user'> | null; name: string | null; members: number; tables: CoveredTable[];
  /** Of these tables, those that they see whole already. */ before: Id<'table'>[];
}
/** `clients`: null if whoever asks doesn't manage access to the base; `count` says how many there are. `open`: exactly these have to be named to publish the page as things are. */
export interface PublishPlan {
  clients: PublishClient[] | null; count: number; open: { tableId: Id<'table'>; name: string | null }[];
  /** For everybody with a link to this page. shown: they see it at once. leftOut: not before somebody who may share it confirms it. otherKind: the link doesn't show such a page. null: nothing changes for them. */
  links: 'shown' | 'leftOut' | 'otherKind' | null;
}
