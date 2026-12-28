import { AppError, INSTALLATION_PERMISSIONS } from '@sharetable/shared';
import type { Id, InstallationPermission } from '@sharetable/shared';
import type { AccessStore } from '../data/access/store.ts';
import { usersBehind } from './change.ts';
import { createReader } from './reader.ts';
import type { Reader } from './reader.ts';
import { decidingGrants } from './role.ts';

/** What nobody with an active account holds. A workspace in the trash counts: it can be restored and then needs an Owner. */
function gaps(store: AccessStore): Set<Id<'workspace'> | InstallationPermission> {
  const reader = createReader(store);
  const found = new Set<Id<'workspace'> | InstallationPermission>();
  for (const id of store.workspaces()) if (!hasOwner(reader, id)) found.add(id);
  for (const permission of INSTALLATION_PERMISSIONS) {
    const holders = store.separateGrantsAt(null).filter((grant) => grant.permission === permission).flatMap((grant) => usersBehind(reader, grant.principal));
    if (!holders.some((userId) => store.userStatus(userId) === 'active')) found.add(permission);
  }
  return found;
}

function hasOwner(reader: Reader, id: Id<'workspace'>): boolean {
  const scope = { level: 'workspace', id } as const;
  return reader.store.roleGrantsAt(scope).filter((grant) => grant.role === 'owner').flatMap((grant) => usersBehind(reader, grant.principal)).some((userId) =>
    reader.store.userStatus(userId) === 'active' && decidingGrants(reader.person(userId), [scope], reader.role).some((grant) => grant.role === 'owner'));
}

/**
 * Does the work and refuses it if a workspace lost its last Owner or the installation its last holder of a permission.
 * Also for suspending and removing users and for groups. Must run inside a transaction, because it looks after the work is done.
 */
export function keepingHolders<T>(store: AccessStore, work: () => T): T {
  return store.transaction(() => {
    const before = gaps(store);
    const result = work();
    const lost = [...gaps(store)].filter((one) => !before.has(one));
    if (lost.length > 0) {
      const installation = lost.some((one) => (INSTALLATION_PERMISSIONS as readonly string[]).includes(one));
      throw new AppError('conflict', installation ? 'At least one active person must keep this permission' : 'A workspace needs at least one active Owner');
    }
    return result;
  });
}
