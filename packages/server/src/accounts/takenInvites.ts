import { AppError, newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { LinkRow } from '../data/accounts/links.ts';
import { recorded } from './audit.ts';
import { missing, timeAt } from './context.ts';
import type { Accounts, Caller, UserActor } from './context.ts';
import { about, inviteOf } from './invites.ts';
import { endSessionsOf } from './sessions.ts';

/** An invite for the address of somebody who has an account by now, for example one that signing in through a provider made. The secret and the address have to fit both. */
export function takeInvite(context: Accounts, caller: Caller, secret: string): void {
  const { actor } = caller;
  if (actor.kind !== 'user' || actor.viewingAs) throw new AppError('notAllowed', 'You are not allowed to do this.');
  recorded(context, { userId: actor.userId, action: 'takeInvite', targetId: actor.userId, address: caller.address }, (note) => {
    const invite = inviteOf(context, secret);
    if (context.data.users.byId(actor.userId)?.email !== invite.email) throw new AppError('conflict', 'This invite is for another address. Sign in with the account that has it.');
    note(giveInvite(context, invite, actor.userId));
    endSessionsOf(context, [actor.userId], actor.sessionId);
  });
}
/** Uses up the invite and gives the account what it brings, in the name of whoever invited, all or nothing. Needs a transaction, and an invite that was just looked at. */
export function giveInvite(context: Accounts, invite: LinkRow, userId: Id<'user'>): Record<string, unknown> {
  const { createdBy, interfaceId, role, groupIds } = invite;
  needFit(context, invite, userId);
  if (!createdBy || !context.data.links.use(invite.id, timeAt(context.clock()))) throw missing();
  const now = context.data.groups.ofUser(userId);
  for (const groupId of groupIds) if (!now.includes(groupId)) context.data.groups.join(groupId, userId);
  if (interfaceId) context.changes.bring(createdBy, userId, { interfaceId, role });
  return { invitedBy: createdBy, groupIds, ...about(invite) };
}
/** They may have got something in this base meanwhile. The limits of a client wouldn't hold them then, and a role that they have isn't changed by accident. */
export function needFit(context: Accounts, { createdBy, interfaceId, role, groupIds }: LinkRow, userId: Id<'user'>): void {
  if (!interfaceId || !createdBy) return;
  const inviter: UserActor = { kind: 'user', userId: createdBy, sessionId: newId('session') };
  const baseId = context.changes.invitedTo(inviter, interfaceId, role)?.baseId;
  if (!baseId) throw missing();
  const place = { baseId, interfaceId };
  if (role !== null) {
    const given = context.changes.sharingOf(inviter, place).grants.find(({ principal }) => principal.type === 'user' && principal.id === userId);
    if (given && given.role !== role) throw new AppError('conflict', 'You have another role on this interface already. Whoever invited you can change it.');
    return;
  }
  for (const groupId of groupIds) {
    try { context.changes.needNothingElse(inviter, place, userId, groupId); } catch (error) {
      if (error instanceof AppError && error.code === 'conflict') throw new AppError('conflict', 'You already have something else here, so this invite doesn’t fit any more. Ask whoever invited you.');
      throw error;
    }
  }
}
