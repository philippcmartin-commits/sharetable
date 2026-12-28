import { AppError, newId } from '@sharetable/shared';
import type { Id, InstallationPermission, RightsChange } from '@sharetable/shared';
import type { Accounts, Caller, UserActor } from './context.ts';

/** Only signed-in people manage an installation: no tokens, no automations, and nobody who is viewing as someone else. */
export function requirePermission(context: Accounts, caller: Caller, permission: InstallationPermission): UserActor {
  const { actor } = caller;
  if (actor.kind !== 'user' || actor.viewingAs || !context.access.can(actor, permission, null).allowed) throw new AppError('notAllowed', 'You are not allowed to do this.');
  return actor;
}

/** Nobody hands out more than they have (decision 002). Call it before the change is written and in the same transaction, and once for all people it affects. */
export function requireWithin(context: Accounts, actor: UserActor, change: RightsChange | readonly RightsChange[]): void {
  const excess = context.access.exceeds(actor, change);
  if (excess.length === 0) return;
  throw new AppError('notAllowed', excess.every(({ what }) => what === 'secret')
    ? 'A secret for scripts is shared with this group and not with you, so you can’t bring anybody into the group. Somebody who may use the secret can, or whoever manages the access to its base takes the group away from it.'
    : 'This would give or take rights that you do not have yourself.');
}

/** Is the person who made a link still allowed to? Their own session may be long over, and rights depend only on the user. */
export function stillAllowed(context: Accounts, userId: Id<'user'>, change: RightsChange | null): boolean {
  if (context.data.users.byId(userId)?.status !== 'active') return false;
  const actor: UserActor = { kind: 'user', userId, sessionId: newId('session') };
  return context.access.can(actor, 'users.manage', null).allowed && (change === null || context.access.exceeds(actor, change).length === 0);
}

/** For work of the server itself that concerns whoever manages the settings, for example its warnings. */
export const maySettings = (context: Pick<Accounts, 'access'>, userId: Id<'user'>): boolean => context.access.can({ kind: 'user', userId, sessionId: newId('session') }, 'settings.manage', null).allowed;
