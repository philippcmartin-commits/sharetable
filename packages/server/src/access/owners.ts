import type { Id } from '@sharetable/shared';
import type { AccessStore } from '../data/access/store.ts';
import { usersBehind } from './change.ts';
import { decide } from './decide.ts';
import { createReader } from './reader.ts';
import { decidingGrants } from './role.ts';
import { accountOf } from './who.ts';

/** Active people who are Owner of this base, by a role on it or on its workspace. For what they are told without asking. */
export function ownersOf(store: AccessStore, baseId: Id<'base'>): Id<'user'>[] {
  const reader = createReader(store);
  const place = reader.livePlace({ level: 'base', id: baseId });
  if (!place) return [];
  const { path } = place;
  const people = new Set(path.flatMap((scope) => store.roleGrantsAt(scope)).filter((grant) => grant.role === 'owner').flatMap((grant) => usersBehind(reader, grant.principal)));
  return [...people].filter((userId) => store.userStatus(userId) === 'active' && decidingGrants(reader.person(userId), path, reader.role).some((grant) => grant.role === 'owner'));
}

/** Active people who manage access to this base. */
export function managersOf(store: AccessStore, baseId: Id<'base'>): Id<'user'>[] {
  const reader = createReader(store);
  const base = { level: 'base', id: baseId } as const;
  const path = reader.livePlace(base)?.path ?? [];
  const people = new Set(path.flatMap((scope) => [...store.roleGrantsAt(scope), ...store.separateGrantsAt(scope)]).flatMap((grant) => usersBehind(reader, grant.principal)));
  return [...people].filter((userId) => store.userStatus(userId) === 'active' && decide(reader, accountOf(reader, userId), 'access.manage', base).allowed);
}
