import type { Id } from '../model/ids.ts';
import type { FilterGroup } from '../model/filters.ts';
import type { FieldAccess, Scope } from './rules.ts';
import type { InstallationPermission, Permission, ScopedPermission, SeparatePermission } from './permissions.ts';
import type { TokenReach } from './tokenRights.ts';

/** "View as this user": reading only, only in this base, and only while the admin has access.manage there. */
export type ViewingAs = { userId: Id<'user'>; baseId: Id<'base'> } | ViewingPlan;
/**
 * The same for somebody who isn't there yet: anyone who has this role on the interface and nothing else, in the group if it is known, with these limits
 * on top of the rules there are.
 */
export interface ViewingPlan {
  userId: null; baseId: Id<'base'>; interfaceId: Id<'interface'>; role: string; groupId: Id<'group'> | null;
  limits: readonly { tableId: Id<'table'>; records: 'none' | FilterGroup }[];
}

/** `refused`: what the admin doesn't let an AI do, whatever its token may. */
export interface ThroughAi { tokenName: string; refused: readonly Permission[] }

/** The acting user. Every call into the data layer has one; there is no default. */
export type Actor =
  | { kind: 'user'; userId: Id<'user'>; sessionId: Id<'session'>; viewingAs?: ViewingAs }
  | ({ kind: 'token'; userId: Id<'user'>; tokenId: Id<'token'>; /** A program with an AI uses it. */ ai?: ThroughAi } & TokenReach)
  | { kind: 'formLink'; formLinkId: Id<'formLink'>; formId: Id<'view'> | Id<'page'> }
  /** Somebody who looks at pages of an interface by link. `from`: their address, only to tell one from another. */
  | { kind: 'viewLink'; viewLinkId: Id<'viewLink'>; interfaceId: Id<'interface'>; pageIds: readonly Id<'page'>[]; from: string }
  | { kind: 'automation'; automationId: Id<'automation'>; runId: Id<'run'>; baseId: Id<'base'>; startedBy: Id<'user'> | null; depth: number; /** See `Cause`. */ byStranger?: true }
  | { kind: 'system'; reason: 'migration' | 'import' | 'schedule' | 'backup' };

/**
 * The door the request came through. A page only opens what the page shows. A draft page needs interface.edit.
 * `item` is the position of one number or chart on a dashboard. Without it, a table that several items use is opened
 * only as far as all of them agree, because one item's fields must not be read with another item's filter.
 */
export type Door = { via: 'base' } | { via: 'page'; pageId: Id<'page'>; draft: boolean; item?: number };

/** Why something is allowed or not. "View as this user" shows it. */
export interface Reason {
  text: string;
  level: Scope['level'] | 'installation' | 'field' | 'record' | 'token' | 'page' | 'default';
  grantId?: Id<'grant'> | Id<'rule'>;
}
export interface Decision { allowed: boolean; reasons: Reason[] }
export interface Explanation {
  permissions: Record<ScopedPermission, Decision>;
  field?: { access: FieldAccess; reasons: Reason[] };
  record?: Decision;
}

/** The result of all rules for one actor, one door and one table. The data layer works only with this. */
export interface TableAccess {
  tableId: Id<'table'>;
  permissions: ReadonlySet<Permission>;
  /** A field that is missing here counts as hidden. */ fields: ReadonlyMap<Id<'field'>, FieldAccess>;
  /**
   * Page fields marked "not shown". The page's own sort, grouping and measures may use them, although `fields` says hidden.
   * Never send their values and never accept them in anything the person chose. Missing: none.
   */
  doorFields?: ReadonlySet<Id<'field'>>;
  /** Records must match at least one of these. null means all records, an empty list none. */
  recordFilters: readonly FilterGroup[] | null;
  /** From the page's own filter. Applies in addition. */ doorFilter: FilterGroup | null;
  /** The page has no comments, or the token no right to them, so nobody reads any here. */ withoutComments?: true;
  /** The token has no right to files: their names are values like others, but nobody opens one here. */ withoutFiles?: true;
  /** A token that adds records and reads none. `fields` are those it can fill, and `recordFilters` lets nothing through. These are the ones of its owner, which a new record has to fit. */
  addsOnly?: { recordFilters: readonly FilterGroup[] | null };
  /** Through a page: which records each link field may be given in addition to those it has. null: none. A field that is missing here takes every record that is visible as a link. */
  linkChoices?: ReadonlyMap<Id<'field'>, FilterGroup | null>;
  /** The order of the page, for requests that name none. It can use `doorFields`, which nobody else can ask for. */ doorSort?: readonly { fieldId: Id<'field'>; direction: 'asc' | 'desc' }[];
  /**
   * Through a page: conditions for showing a field that are worked out here for each record, because this person can't see all fields in them. null: never shown.
   * `withholds`: somebody nobody knows, who doesn't get the value of a hidden field.
   */
  doorShowing?: readonly { fieldId: Id<'field'>; filter: FilterGroup | null }[]; withholds?: true;
  /** Buttons of the page that open an address, worked out for each record that is sent. Missing: none, and in a draft nobody gets any. */ doorButtons?: readonly { id: string; formula: string; timeZone: string }[];
  /** What buttons of the page do with a record, as far as this person may: these fields are written with what the page says, and only through a button. Missing: nothing. */
  doorActs?: { writes: ReadonlySet<Id<'field'>>; deletes: boolean };
}

/**
 * Everything that can hand out rights, not only grants. All of it goes through the same check.
 * Only taking away in a way that can be undone (suspend, end sessions, leave a group) is free for user managers, unless it lifts a restriction.
 */
export type RightsChange =
  /** null takes the role away. */
  | { kind: 'grant'; scope: Scope; userOrGroup: Id<'user'> | Id<'group'>; to: string | null }
  /** Export, tokens and so on, or with scope null users.manage and settings.manage. */
  | { kind: 'separate'; scope: Scope | null; userOrGroup: Id<'user'> | Id<'group'>; permission: SeparatePermission | InstallationPermission; given: boolean }
  /** All groups the person is in afterwards. For an invite: a new user ID that nobody has yet. */
  | { kind: 'membership'; userId: Id<'user'>; groupIds: readonly Id<'group'>[] }
  /** Without `rank` it stays as it is. */
  | { kind: 'role'; roleId: Id<'role'>; permissions: readonly ScopedPermission[]; rank?: number }
  /** Acting as the person, or for "remove" something only they could undo: the actor needs at least the person's rights. */
  | { kind: 'account'; userId: Id<'user'>; action: 'resetLink' | 'restore' | 'removeSecondFactor' | 'remove' };

export interface AccessService {
  can(actor: Actor, permission: Permission, scope: Scope | null): Decision;
  /** Like `can`, for something that is in the trash, itself or with something above it. Only for restoring it or deleting it for good. */
  canInTrash(actor: Actor, permission: Permission, scope: Scope): boolean;
  /** May they give and take roles and separate permissions here? access.manage here or on the workspace above. Opens nothing else. */
  canGrant(actor: Actor, scope: Scope): boolean;
  table(actor: Actor, door: Door, tableId: Id<'table'>): TableAccess;
  /**
   * What the change would give to anyone affected beyond the actor's own rights there. Must be empty.
   * For joining a group also what it would take from the person. With several changes the answer is about the first one that is too much.
   * Ask before the change is written, and at once for everyone one operation affects. A group stands for anyone who may join it later, so an empty group is checked too.
   * "rule" means: a field or record rule that treats them differently is touched, and the actor lacks access.manage in that base.
   * "secret" means: a secret of scripts is shared with the group, and the actor may not use it.
   */
  exceeds(actor: Actor, change: RightsChange | readonly RightsChange[]): { userId: Id<'user'> | Id<'group'>; scope: Scope | null; what: Permission | 'rule' | 'secret' }[];
  explain(admin: Actor, asUser: Id<'user'>, target: Scope | { fieldId: Id<'field'> } | { recordId: Id<'record'> }): Explanation;
}
