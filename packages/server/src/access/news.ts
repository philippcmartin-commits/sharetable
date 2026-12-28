import type { AccessNews, Actor, Id, Scope, SeparatePermission } from '@sharetable/shared';
import type { AccessStore } from '../data/access/store.ts';
import { rightsAt } from './decide.ts';
import { knownIn } from './people.ts';
import { createReader } from './reader.ts';
import type { Reader } from './reader.ts';
import { accountOf, whoIs } from './who.ts';
import type { Who } from './who.ts';

/**
 * Roles and permissions this person was given, as far as they still have them and can open the place: read with the rights of now, like everything in the inbox.
 * Nothing while they view as somebody else.
 */
export function accessNewsOf(store: AccessStore, actor: Actor): AccessNews[] {
  if (actor.kind !== 'user' || actor.viewingAs) return [];
  const stored = store.accessNewsOf(actor.userId);
  if (stored.length === 0) return [];
  const reader = createReader(store);
  const who = whoIs(reader, actor);
  return stored.flatMap(({ id, grantId, by, at, unread }): AccessNews[] => {
    const role = who.person?.roleGrants.find((grant) => grant.id === grantId);
    const right = who.person?.separateGrants.find((grant) => grant.id === grantId);
    const scope = (role ?? right)?.scope;
    const info = role ? reader.role(role.role) : null;
    if (!scope || (role && !info) || !rightsAt(reader, who, scope)?.open) return [];
    const baseId = reader.livePlace(scope)?.baseId ?? null;
    return [{
      id, at, unread, scope, baseId, name: store.nameOf(scope),
      // With an interface only, the base behind it stays unknown.
      baseName: scope.level === 'table' && baseId ? store.nameOf({ level: 'base', id: baseId }) : null,
      by: by && mayKnow(reader, who, scope, baseId, by.id) ? by : null,
      role: info && { id: info.ref, name: info.name, builtIn: !info.ref.startsWith('rol') }, permission: right ? right.permission as SeparatePermission : null,
    }];
  });
}
/** Whoever has an interface only doesn't learn who else is there. */
function mayKnow(reader: Reader, who: Who, scope: Scope, baseId: Id<'base'> | null, userId: Id<'user'>): boolean {
  if (baseId) return knownIn(reader, who, baseId)?.(userId) ?? false;
  return rightsAt(reader, accountOf(reader, userId), scope)?.open === true;
}
