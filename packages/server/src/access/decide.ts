import { INSTALLATION_PERMISSIONS, SCOPED_PERMISSIONS, t } from '@sharetable/shared';
import type { Decision, Id, Permission, Reason, Scope, ScopedPermission } from '@sharetable/shared';
import type { Place, RoleRef } from '../data/access/rows.ts';
import type { Reader } from './reader.ts';
import { installationGrants, rightsOnPath } from './role.ts';
import type { Who } from './who.ts';

/** The rights of an actor in one place. */
export interface Rights {
  has(permission: ScopedPermission): boolean;
  all(): Set<ScopedPermission>;
  decide(permission: ScopedPermission): Decision;
  /** For rules that name a role. */ roles: readonly RoleRef[];
  /** A role other than "No access", or an actor that needs none. Only where a token or "view as" reaches. */ open: boolean;
  /**
   * The person manages access here, or the server does it itself. Then field and record rules don't apply to a table that is opened through the
   * base; through a page `unboundOnPages` decides. Taken from the grants before a token or "view as" cuts them, because both show what that person sees.
   */
  noRules: boolean;
}

const nothingHere = (): Reason => ({ text: t('Not found'), level: 'default' });

/** Doesn't look at the trash. For requests use `rightsAt`. */
export function rightsIn(reader: Reader, who: Who, place: Place): Rights {
  // By link there is nothing outside of the one interface, whatever else is asked for.
  const isOutside = who.link !== null && !place.path.some(({ level, id }) => level === 'interface' && id === who.link?.interfaceId);
  const own = who.person ? rightsOnPath(who.person, place.path, reader.role) : null;
  const decide = (permission: ScopedPermission): Decision => {
    if (who.nothing) return { allowed: false, reasons: [who.nothing] };
    if (isOutside) return { allowed: false, reasons: [nothingHere()] };
    const limit = who.limit(permission, place);
    if (limit) return { allowed: false, reasons: [limit] };
    if (who.fixed) {
      const allowed = who.fixed.has(permission);
      return { allowed, reasons: [{ text: allowed ? t('The server does this itself') : t('Not needed for what the server does here'), level: 'default' }] };
    }
    const granted = own?.granted.get(permission);
    return granted ? { allowed: true, reasons: [...granted] } : { allowed: false, reasons: [...(own?.reasons ?? [nothingHere()])] };
  };
  // The limit of an actor says for every place whether it can at least read there.
  const reaches = !who.nothing && !isOutside && who.limit('record.read', place) === null;
  const has = (permission: ScopedPermission): boolean => decide(permission).allowed;
  return {
    has, decide, all: () => new Set(SCOPED_PERMISSIONS.filter(has)),
    roles: own?.roles ?? [], open: reaches && (who.fixed !== null || own?.open === true),
    noRules: !who.nothing && who.link === null && (who.fixed !== null || own?.granted.has('access.manage') === true),
  };
}

/** Giving and taking roles and separate permissions in one place. */
export interface GrantRights { manages: boolean; /** What the person can give to others and take from them. */ holds(permission: ScopedPermission): boolean }

/**
 * Whoever has access.manage on the workspace keeps it for grants on everything inside, whatever a lower level gives them, and is
 * measured by what they have up there. Otherwise a base could be closed to them with nobody left who can open it.
 * Only for grants: records, fields and rules need the rights in the place itself.
 */
export function grantRightsIn(reader: Reader, who: Who, place: Place): GrantRights {
  const here = rightsIn(reader, who, place);
  const workspace = rightsIn(reader, who, { path: place.path.slice(0, 1), baseId: null, inTrash: place.inTrash });
  const fromAbove = workspace.has('access.manage');
  return { manages: fromAbove || here.has('access.manage'), holds: (permission) => here.has(permission) || (fromAbove && workspace.has(permission)) };
}

/**
 * Through a page the rules of a table drop out only for who could change them: access.manage on the base and on the table. An Owner of the
 * interface alone is bound by them, and so is an Owner of the base who is limited on this table.
 */
export function unboundOnPages(reader: Reader, who: Who, tableId: Id<'table'>): boolean {
  const table = reader.livePlace({ level: 'table', id: tableId });
  return table?.baseId != null && rightsIn(reader, who, table).noRules && rightsAt(reader, who, { level: 'base', id: table.baseId })?.noRules === true;
}

/** null: does not exist or is in the trash, itself or with something above it. */
export function rightsAt(reader: Reader, who: Who, scope: Scope): Rights | null {
  const place = reader.livePlace(scope);
  return place ? rightsIn(reader, who, place) : null;
}

const INSTALLATION: ReadonlySet<string> = new Set(INSTALLATION_PERMISSIONS);
const isScoped = (permission: Permission): permission is ScopedPermission => !INSTALLATION.has(permission);

export function decideInTrash(reader: Reader, who: Who, permission: Permission, scope: Scope): boolean {
  const place = reader.place(scope);
  return place !== null && isScoped(permission) && rightsIn(reader, who, place).has(permission);
}

export function decide(reader: Reader, who: Who, permission: Permission, scope: Scope | null): Decision {
  const no = (reason: Reason): Decision => ({ allowed: false, reasons: [reason] });
  if (who.nothing) return no(who.nothing);
  if (isScoped(permission)) {
    if (!scope) return no({ text: t('This permission only applies inside a workspace'), level: 'default' });
    return rightsAt(reader, who, scope)?.decide(permission) ?? no(nothingHere());
  }
  if (scope) return no({ text: t('This permission applies to the whole installation, not to one place'), level: 'installation' });
  const limit = who.limit(permission, null);
  if (limit) return no(limit);
  const grants = who.person ? installationGrants(who.person, permission) : [];
  if (grants.length === 0) return no({ text: t('Nobody gave this permission'), level: 'installation' });
  return {
    allowed: true,
    reasons: grants.map((grant) => ({ text: grant.principal.type === 'user' ? t('Permission for the installation, given directly') : t('Permission for the installation, given to a group'), level: 'installation', grantId: grant.id })),
  };
}
