import { newId } from '@sharetable/shared';
import type { Actor, Id, roleGrantSchema } from '@sharetable/shared';
import type { RoleGrant } from '../../data/access/rows.ts';
import { samePrincipal, usersBehind } from '../change.ts';
import { keepingHolders } from '../holders.ts';
import { outcomeOf } from '../outcome.ts';
import { inChange, missing, needGrants, needPrincipal, needWithin } from './check.ts';
import type { ChangeParts, Changed, PathScope, Saved } from './check.ts';
import { tellOf } from './tell.ts';

export function roleGrantChanges(parts: ChangeParts) {
  return {
    /** Gives a role or replaces the one the person or group has in exactly this place. */
    grantRole: (actor: Actor, path: PathScope, input: ReturnType<typeof roleGrantSchema.parse>): Saved<'grant'> => inChange(parts, actor, (check) => {
      const { store, reader } = check;
      const { principal, scope, role } = input;
      needGrants(check, path, scope);
      if (!reader.role(role)) throw missing();
      needPrincipal(check, principal);
      const current = store.roleGrantsAt(scope).find((grant) => samePrincipal(grant.principal, principal));
      const change = { kind: 'grant', scope, userOrGroup: principal.id, to: role } as const;
      needWithin(check, change);
      const outcome = outcomeOf(reader, change);
      const grant: RoleGrant = { id: current?.id ?? newId('grant'), principal, scope, role };
      keepingHolders(store, () => store.saveRoleGrant(grant, check.userId, check.at));
      tellOf(check, grant.id, outcome);
      return { id: grant.id, affected: current?.role === role ? [] : [...usersBehind(reader, principal)], losing: outcome.losing };
    }),
    revokeRole: (actor: Actor, path: PathScope, grantId: Id<'grant'>): Changed => inChange(parts, actor, (check) => {
      const { store, reader } = check;
      needGrants(check, path);
      const grant = store.roleGrant(grantId);
      if (!grant) throw missing();
      needGrants(check, path, grant.scope);
      const change = { kind: 'grant', scope: grant.scope, userOrGroup: grant.principal.id, to: null } as const;
      needWithin(check, change);
      const { losing } = outcomeOf(reader, change);
      keepingHolders(store, () => store.removeRoleGrant(grant.id));
      return { affected: [...usersBehind(reader, grant.principal)], losing };
    }),
  };
}
