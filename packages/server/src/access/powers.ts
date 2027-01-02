import type { Id } from '@toastable/shared';
import type { AccessStore } from '../data/access/store.ts';
import { rightsAt } from './decide.ts';
import { createReader } from './reader.ts';
import { accountOf } from './who.ts';

/** What somebody could do great harm with. By themselves or through a group, and also in what is in the trash or stands behind another role: that can change any time. */
export interface Powers { users: boolean; settings: boolean; /** Owner of something. */ owner: boolean; /** Manages the access to something, as an Owner or not. */ access: boolean;
  /** Has more than interfaces by now, or manages something here. Unlike the others it says nothing about harm. */ inside: boolean }

export function powersOf(store: AccessStore, userId: Id<'user'>): Powers {
  const reader = createReader(store);
  const who = accountOf(reader, userId);
  const { roleGrants, separateGrants } = reader.person(userId);
  const has = (permission: string): boolean => separateGrants.some((grant) => grant.permission === permission && grant.scope === null);
  return {
    users: has('users.manage'), settings: has('settings.manage'), owner: roleGrants.some((grant) => grant.role === 'owner'),
    access: roleGrants.some((grant) => reader.role(grant.role)?.permissions.has('access.manage') === true),
    // A permission without a role does nothing, and "No access" can take back what a group gives.
    inside: separateGrants.some(({ scope }) => scope === null) || roleGrants.some(({ scope }) => scope.level !== 'interface' && (rightsAt(reader, who, scope)?.all().size ?? 0) > 0),
  };
}
