import { AppError, isId, newId } from '@sharetable/shared';
import type { Actor, customRoleSchema, Id } from '@sharetable/shared';
import type { CustomRole } from '../../data/access/rows.ts';
import { usersBehind } from '../change.ts';
import { outcomeOf } from '../outcome.ts';
import { builtInRoles, createReader } from '../reader.ts';
import type { RoleInfo } from '../role.ts';
import { inChange, missing, needInstallation, needWithin } from './check.ts';
import type { ChangeParts, Changed, Check, Saved } from './check.ts';

type Input = ReturnType<typeof customRoleSchema.parse>;

const plain = (name: string): string => name.normalize('NFKC').trim().toLowerCase();

/** A role that looks like a built-in one could have any permissions, and whoever gives it would not notice. */
function needFreeName({ store }: Check, name: string, own: Id<'role'> | null): void {
  const taken = store.customRoleNamed(name);
  if ((taken && taken.id !== own) || builtInRoles.some((role) => plain(role.name) === plain(name))) throw new AppError('conflict', 'There is already a role with this name', { path: ['name'] });
}
function needRole({ store }: Check, id: Id<'role'>): CustomRole {
  const role = isId('role', id) ? store.customRole(id) : null;
  if (!role) throw missing();
  return role;
}

export function customRoleChanges(parts: ChangeParts) {
  const { store } = parts;
  return {
    /** For everyone signed in; the names of roles are not secret. Highest rank last. */
    listRoles(): RoleInfo[] {
      const reader = createReader(store);
      return [...builtInRoles, ...store.customRoles().flatMap((role) => reader.role(role.id) ?? [])].sort((a, b) => a.rank - b.rank);
    },
    /** Nobody has the role yet. Whether someone may give it to others is checked when they do. */
    createRole: (actor: Actor, input: Input): Saved<'role'> => inChange(parts, actor, (check) => {
      needInstallation(check, 'users.manage');
      needFreeName(check, input.name, null);
      const id = newId('role');
      store.saveCustomRole({ id, name: input.name, rank: input.rank, permissions: [...new Set(input.permissions)] });
      return { id, affected: [], losing: [] };
    }),
    /** Counts everywhere the role is given, also in workspaces the user knows nothing about. */
    updateRole: (actor: Actor, roleId: Id<'role'>, input: Input): Changed => inChange(parts, actor, (check) => {
      needInstallation(check, 'users.manage');
      const role = needRole(check, roleId);
      needFreeName(check, input.name, role.id);
      const change = { kind: 'role', roleId: role.id, permissions: input.permissions, rank: input.rank } as const;
      needWithin(check, change);
      const { losing } = outcomeOf(check.reader, change);
      store.saveCustomRole({ id: role.id, name: input.name, rank: input.rank, permissions: [...new Set(input.permissions)] });
      const permissions = new Set<string>(input.permissions);
      const isOther = role.rank !== input.rank || permissions.size !== new Set(role.permissions).size || role.permissions.some((one) => !permissions.has(one));
      return { affected: !isOther ? [] : [...new Set(store.roleGrantsWith(role.id).flatMap((grant) => usersBehind(check.reader, grant.principal)))], losing };
    }),
    removeRole: (actor: Actor, roleId: Id<'role'>): Changed => inChange(parts, actor, (check) => {
      needInstallation(check, 'users.manage');
      const role = needRole(check, roleId);
      if (store.roleGrantsWith(role.id).length > 0) throw new AppError('conflict', 'This role is still given to someone');
      if (store.roleInRules(role.id)) throw new AppError('conflict', 'A field or record rule still names this role');
      store.removeCustomRole(role.id);
      return { affected: [], losing: [] };
    }),
  };
}
