import type { Id } from '@sharetable/shared';
import type { AccessStore } from '../data/access/store.ts';
import { createReader } from './reader.ts';

/** What somebody could do great harm with. By themselves or through a group, and also in what is in the trash or stands behind another role: that can change any time. */
export interface Powers { users: boolean; settings: boolean; /** Owner of something. */ owner: boolean; /** Manages the access to something, as an Owner or not. */ access: boolean }

export function powersOf(store: AccessStore, userId: Id<'user'>): Powers {
  const reader = createReader(store);
  const { roleGrants, separateGrants } = reader.person(userId);
  const has = (permission: string): boolean => separateGrants.some((grant) => grant.permission === permission && grant.scope === null);
  return {
    users: has('users.manage'), settings: has('settings.manage'), owner: roleGrants.some((grant) => grant.role === 'owner'),
    access: roleGrants.some((grant) => reader.role(grant.role)?.permissions.has('access.manage') === true),
  };
}
