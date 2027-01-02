import { AppError, newId } from '@toastable/shared';
import type { BodyOf, Id, InvitesAnswer, NewLink, SharingAnswer } from '@toastable/shared';
import type { UserRow } from '../data/accounts/users.ts';
import { recorded } from './audit.ts';
import { callerId, missing, timeAt } from './context.ts';
import type { Accounts, Caller, UserActor } from './context.ts';
import { requireFreeName } from './groups.ts';
import { addInvite, listInvites, openInvites } from './invites.ts';
import { requirePermission, requireWithin } from './permissions.ts';
import { endSessionsOf } from './sessions.ts';
import { inviteToAccount, setUpAccount } from './readyMade.ts';
import { normalEmail } from './signIn.ts';

interface Place { baseId: Id<'base'>; interfaceId: Id<'interface'> }

/** Who has an interface, and the open invites to it for those who may invite. Others are told whom to ask. */
export function readSharing(context: Accounts, caller: Caller, place: Place): Omit<SharingAnswer, 'inviting' | 'byLink'> & { inviting: Omit<InvitesAnswer, 'canJoin'> | null } {
  const now = context.changes.sharingOf(caller.actor, place);
  if (!context.access.can(caller.actor, 'users.manage', null).allowed) return { ...now, inviting: null };
  const { invites, canMail } = listInvites(context, caller);
  return { ...now, inviting: { invites: invites.filter((invite) => invite.interface?.id === place.interfaceId), canMail }, mayInvite: [] };
}

/**
 * Gives an interface to one person, with an account or without one, in one transaction: the group and its limits, the role, and the invite.
 * null: the person has it now. Otherwise the link that brings them there. With a name for an address without an account, the account is set up now.
 */
export function shareInterface(context: Accounts, caller: Caller, place: Place, { to, role, client, open, byMail }: BodyOf<'shareInterface'>): NewLink | null {
  return recorded(context, { userId: callerId(caller), action: 'shareInterface', targetId: place.interfaceId, address: caller.address }, (note) => {
    const { actor } = caller;
    if (actor.kind !== 'user' || actor.viewingAs) throw new AppError('notAllowed', 'You are not allowed to do this.');
    note({ ...('email' in to ? { email: normalEmail(to.email) } : { userId: to.userId }), role, ...(byMail ? { byMail } : {}) });
    // Before anything is looked up: whoever may not invite must not learn here who has an account.
    if ('email' in to || client) needInviting(context, caller);
    let userId = 'email' in to ? ownerOf(context, normalEmail(to.email)) : to.userId;
    const groupId = client ? shareWithClients(context, actor, place, { role, client, open }) : null;
    if (client) note({ groupId, limits: client.limits.map((limit) => limit.tableId), open });
    let madeNow: UserRow | null = null;
    if (userId === null) {
      const { email: written, name } = to as { email: string; name?: string };
      const email = normalEmail(written);
      if (openInvites(context, email).length > 0) throw new AppError('conflict', 'There is already an open invite for this address. Withdraw it first, or send it again.', { path: ['to'] });
      if (name !== undefined) { madeNow = setUpAccount(context, email, name); userId = madeNow.id; note({ userId }); }
      else {
        const link = addInvite(context, actor, { email, groupIds: groupId ? [groupId] : [], interfaceId: place.interfaceId, role: groupId ? null : role, byMail });
        note({ invited: true });
        return link;
      }
    }
    if (groupId) join(context, actor, place, userId, groupId); else giveRole(context, actor, place, userId, role);
    return madeNow && inviteToAccount(context, actor, madeNow, { interfaceId: place.interfaceId, byMail });
  });
}

function needInviting(context: Accounts, caller: Caller): void {
  if (!context.access.can(caller.actor, 'users.manage', null).allowed) throw new AppError('notAllowed', 'Only somebody who manages people can invite somebody by email or set up a client. This window says who does');
  requirePermission(context, caller, 'users.manage');
}
/** null: nobody yet. */
function ownerOf(context: Accounts, email: string): Id<'user'> | null {
  const user = context.data.users.byEmail(email);
  if (user?.status === 'suspended') throw new AppError('conflict', 'The account with this address is suspended. Restore it first.', { path: ['to'] });
  return user?.id ?? null;
}

function shareWithClients(context: Accounts, actor: UserActor, place: Place, { role, client, open }: Pick<BodyOf<'shareInterface'>, 'role' | 'open'> & { client: NonNullable<BodyOf<'shareInterface'>['client']> }): Id<'group'> {
  let groupId: Id<'group'>;
  if ('id' in client.group) groupId = client.group.id;
  else {
    groupId = newId('group');
    requireFreeName(context, client.group.name, groupId);
    context.data.groups.add({ id: groupId, name: client.group.name.trim(), createdAt: timeAt(context.clock()) });
  }
  const { losing } = context.changes.shareWithGroup(actor, place, { role, groupId, limits: client.limits }, open);
  endSessionsOf(context, losing, actor.sessionId);
  return groupId;
}
function join(context: Accounts, actor: UserActor, place: Place, userId: Id<'user'>, groupId: Id<'group'>): void {
  if (context.data.users.byId(userId)?.status !== 'active') throw missing();
  context.changes.needNothingElse(actor, place, userId, groupId);
  const now = context.data.groups.ofUser(userId);
  if (now.includes(groupId)) return;
  requireWithin(context, actor, { kind: 'membership', userId, groupIds: [...now, groupId] });
  context.data.groups.join(groupId, userId);
  endSessionsOf(context, [userId], actor.sessionId);
}
/** The list in the same window changes a role that somebody has. Here it would be lowered or raised by accident. */
function giveRole(context: Accounts, actor: UserActor, place: Place, userId: Id<'user'>, role: BodyOf<'shareInterface'>['role']): void {
  const given = context.changes.sharingOf(actor, place).grants.find(({ principal }) => principal.type === 'user' && principal.id === userId);
  if (given && given.role !== role) throw new AppError('conflict', 'This person has another role on this interface already. Change it in the list.', { path: ['to'] });
  const { losing } = context.changes.grantRole(actor, { level: 'base', id: place.baseId }, { principal: { type: 'user', id: userId }, scope: { level: 'interface', id: place.interfaceId }, role });
  endSessionsOf(context, losing, actor.sessionId);
}
