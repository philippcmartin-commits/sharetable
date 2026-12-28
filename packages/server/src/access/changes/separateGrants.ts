import { newId } from '@sharetable/shared';
import type { Actor, Id, installationGrantSchema, separateGrantSchema } from '@sharetable/shared';
import type { SeparateGrant } from '../../data/access/rows.ts';
import { samePrincipal, usersBehind } from '../change.ts';
import { keepingHolders } from '../holders.ts';
import { outcomeOf } from '../outcome.ts';
import { inChange, missing, needGrants, needInstallation, needPrincipal, needWithin } from './check.ts';
import type { ChangeParts, Changed, Check, PathScope, Saved } from './check.ts';
import { tellOf } from './tell.ts';

function give(check: Check, wanted: Omit<SeparateGrant, 'id'>): Saved<'grant'> {
  const { store, reader } = check;
  const { principal, scope, permission } = wanted;
  needPrincipal(check, principal);
  const change = { kind: 'separate', scope, userOrGroup: principal.id, permission, given: true } as const;
  needWithin(check, change);
  const current = store.separateGrantsAt(scope).find((grant) => grant.permission === permission && samePrincipal(grant.principal, principal));
  const id = current?.id ?? newId('grant');
  if (current) return { id, affected: [], losing: [] };
  const outcome = outcomeOf(reader, change);
  store.saveSeparateGrant({ id, ...wanted }, check.userId, check.at);
  const affected = [...usersBehind(reader, principal)];
  if (scope) tellOf(check, id, outcome);
  // People and settings are the whole installation, so whoever gets them begins with a new session.
  return { id, affected, losing: scope ? outcome.losing : affected };
}
function take(check: Check, grant: SeparateGrant): Changed {
  const { store, reader } = check;
  const change = { kind: 'separate', scope: grant.scope, userOrGroup: grant.principal.id, permission: grant.permission, given: false } as const;
  needWithin(check, change);
  const { losing } = outcomeOf(reader, change);
  keepingHolders(store, () => store.removeSeparateGrant(grant.id));
  const affected = [...usersBehind(reader, grant.principal)];
  return { affected, losing: grant.scope ? losing : affected };
}

/** Export, tokens, automations, forms by link and sharing interfaces, and the two permissions of the whole installation. */
export function separateGrantChanges(parts: ChangeParts) {
  return {
    grantSeparate: (actor: Actor, path: PathScope, input: ReturnType<typeof separateGrantSchema.parse>): Saved<'grant'> => inChange(parts, actor, (check) => {
      needGrants(check, path, input.scope);
      return give(check, input);
    }),
    revokeSeparate: (actor: Actor, path: PathScope, grantId: Id<'grant'>): Changed => inChange(parts, actor, (check) => {
      needGrants(check, path);
      const grant = check.store.separateGrant(grantId);
      if (!grant?.scope) throw missing();
      needGrants(check, path, grant.scope);
      return take(check, grant);
    }),
    listInstallation: (actor: Actor): SeparateGrant[] => inChange(parts, actor, (check) => {
      needInstallation(check, 'users.manage');
      return check.store.separateGrantsAt(null);
    }),
    grantInstallation: (actor: Actor, input: ReturnType<typeof installationGrantSchema.parse>): Saved<'grant'> => inChange(parts, actor, (check) => {
      needInstallation(check, 'users.manage');
      return give(check, { ...input, scope: null });
    }),
    revokeInstallation: (actor: Actor, grantId: Id<'grant'>): Changed => inChange(parts, actor, (check) => {
      needInstallation(check, 'users.manage');
      const grant = check.store.separateGrant(grantId);
      if (!grant || grant.scope) throw missing();
      return take(check, grant);
    }),
  };
}
