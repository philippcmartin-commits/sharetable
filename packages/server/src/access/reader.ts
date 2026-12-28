import { BUILT_IN_ROLE_PERMISSIONS, BUILT_IN_ROLE_RANK, BUILT_IN_ROLES, pageConfigSchema, phrase, SCOPED_PERMISSIONS } from '@sharetable/shared';
import type { BuiltInRole, Id, PageConfig, Scope, ScopedPermission } from '@sharetable/shared';
import type { AccessField, AccessPage, FieldRule, Place, RecordRule, RoleRef } from '../data/access/rows.ts';
import type { AccessStore } from '../data/access/store.ts';
import type { SyncLimits } from '../data/syncs/limits.ts';
import type { Person, RoleInfo } from './role.ts';

/**
 * Reads each thing at most once. Made for one request or one check and then thrown away,
 * so rights that someone else changed count at the next request.
 */
export interface Reader {
  readonly store: AccessStore;
  /** Whatever the status of the account. `who.ts` checks that. */ person(userId: Id<'user'>): Person;
  role(ref: RoleRef): RoleInfo | null;
  place(scope: Scope): Place | null;
  /** null: missing or in the trash. */ livePlace(scope: Scope): Place | null;
  liveFields(tableId: Id<'table'>): readonly AccessField[];
  rules(tableId: Id<'table'>): { fields: readonly FieldRule[]; records: readonly RecordRule[] };
  /** What the sync of this copy doesn't allow. null: the table is no copy. */ syncLimits(tableId: Id<'table'>): SyncLimits | null;
  page(id: Id<'page'>): AccessPage | null;
  /** null: there is none, or it can't be read. */ config(id: Id<'page'>, draft: boolean): PageConfig | null;
  members(groupId: Id<'group'>): readonly Id<'user'>[];
}

const KNOWN: ReadonlySet<string> = new Set(SCOPED_PERMISSIONS);
/** Names this program doesn't know are left out, so an old name can't turn into a right. */
export const knownPermissions = (names: readonly string[]): ReadonlySet<ScopedPermission> => new Set(names.filter((name): name is ScopedPermission => KNOWN.has(name)));

const NAMES: Record<BuiltInRole, string> = {
  none: phrase('No access'), viewer: phrase('Viewer'), commenter: phrase('Commenter'), editor: phrase('Editor'), creator: phrase('Creator'), owner: phrase('Owner'),
};
export const builtInRoles: readonly RoleInfo[] = BUILT_IN_ROLES.map((ref) => ({ ref, name: NAMES[ref], rank: BUILT_IN_ROLE_RANK[ref], permissions: BUILT_IN_ROLE_PERMISSIONS[ref] }));

export function createReader(store: AccessStore): Reader {
  const kept = new Map<string, unknown>();
  const keep = <T>(key: string, read: () => T): T => {
    if (!kept.has(key)) kept.set(key, read());
    return kept.get(key) as T;
  };
  const place = (scope: Scope): Place | null => keep(`place ${scope.level} ${scope.id}`, () => store.place(scope)); // no text
  const page = (id: Id<'page'>): AccessPage | null => keep(`page ${id}`, () => store.page(id)); // no text
  return {
    store, place,
    // no text
    person: (userId) => keep(`person ${userId}`, () => personIn(store, userId, store.groupsOf(userId))),
    // no text
    role: (ref) => builtInRoles.find((role) => role.ref === ref) ?? keep(`role ${ref}`, () => {
      const stored = store.customRole(ref);
      return stored ? { ref, name: stored.name, rank: stored.rank, permissions: knownPermissions(stored.permissions) } : null;
    }),
    livePlace(scope) { const found = place(scope); return found && !found.inTrash ? found : null; },
    // no text
    liveFields: (tableId) => keep(`fields ${tableId}`, () => store.fieldsOf(tableId).filter((field) => !field.inTrash)),
    // no text
    rules: (tableId) => keep(`rules ${tableId}`, () => ({ fields: store.fieldRulesOf(tableId), records: store.recordRulesOf(tableId) })),
    // no text
    syncLimits: (tableId) => keep(`sync ${tableId}`, () => store.syncLimits(tableId)),
    page,
    // no text
    config: (id, draft) => keep(`config ${id} ${draft}`, () => pageConfigSchema.safeParse(page(id)?.[draft ? 'draft' : 'published']).data ?? null),
    // no text
    members: (groupId) => keep(`members ${groupId}`, () => store.membersOf(groupId)),
  };
}

/** The person as they would be in exactly these groups. userId null: anyone who is in these groups and has nothing else. */
export function personIn(store: AccessStore, userId: Id<'user'> | null, groupIds: readonly Id<'group'>[]): Person {
  return { userId, groupIds: new Set(groupIds), roleGrants: store.roleGrantsOf(userId, groupIds), separateGrants: store.separateGrantsOf(userId, groupIds) };
}
