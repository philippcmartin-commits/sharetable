import { AppError, newId } from '@toastable/shared';
import type { Id, InvitesAnswer, NewLink } from '@toastable/shared';
import type { LinkRow } from '../data/accounts/links.ts';
import { recorded } from './audit.ts';
import { DAY, callerId, missing, timeAt } from './context.ts';
import type { Accounts, Caller, UserActor } from './context.ts';
import { checkNewPassword } from './passwordRules.ts';
import { requirePermission, requireWithin, stillAllowed } from './permissions.ts';
import { hashSecret, newSecret } from './secrets.ts';
import { openSession } from './sessions.ts';
import type { NewSession } from './sessions.ts';
import { inviteToAccount, isWaiting, moveIn, setUpAccount, waitingFor } from './readyMade.ts';
import { normalEmail } from './signIn.ts';
import { linkAddress, needLinkAddress, providerRules } from './ways.ts';

const INVITE_VALID_FOR = 7 * DAY;

/**
 * The secret goes into the part of the link after "#", so it reaches no server log. A new invite replaces an open one for the same address.
 * With a name the account is set up now, and the invite leads to it.
 */
export function inviteUser(context: Accounts, caller: Caller, input: { email: string; name?: string | undefined; groupIds: readonly Id<'group'>[]; byMail?: boolean }): NewLink {
  const email = normalEmail(input.email);
  const groupIds = [...new Set(input.groupIds)];
  return recorded(context, { userId: callerId(caller), action: 'invite', address: caller.address }, (note) => {
    note({ email, groupIds, ...(input.byMail ? { byMail: true } : {}) });
    const actor = requirePermission(context, caller, 'users.manage');
    // It would take the interface away again without a word.
    if (openInvites(context, email).some((link) => link.interfaceId !== null)) throw new AppError('conflict', 'There is an open invite to an interface for this address. Withdraw it first.', { path: ['email'] });
    const byMail = input.byMail === true;
    if (input.name === undefined) return addInvite(context, actor, { email, groupIds, byMail, interfaceId: null, role: null });
    needGroups(context, actor, groupIds);
    const user = setUpAccount(context, email, input.name);
    for (const groupId of groupIds) context.data.groups.join(groupId, user.id);
    note({ userId: user.id });
    return inviteToAccount(context, actor, user, { interfaceId: null, byMail });
  });
}
/** The secret of the old one is stored nowhere, so this makes a new one, in the name of whoever asks and with everything that needs. */
export function sendInviteAgain(context: Accounts, caller: Caller, inviteId: Id<'invite'>): NewLink {
  return recorded(context, { userId: callerId(caller), action: 'invite', targetId: inviteId, address: caller.address }, (note) => {
    const actor = requirePermission(context, caller, 'users.manage');
    const old = context.data.links.byId('invite', inviteId);
    if (!old || old.usedAt || timeAt(context.clock()) >= old.expiresAt) throw missing();
    const { email, groupIds, interfaceId, role } = old;
    note({ email, groupIds, ...about(old), byMail: true, again: true });
    if (old.userId) {
      const user = waitingFor(context, { ...old, createdBy: actor.userId });
      if (!user) throw missing();
      return inviteToAccount(context, actor, user, { interfaceId, byMail: true });
    }
    return addInvite(context, actor, { email, groupIds, interfaceId, role, byMail: true });
  });
}
type Wanted = Pick<LinkRow, 'email' | 'groupIds' | 'interfaceId' | 'role'> & { byMail: boolean };
/** For the log. */
export const about = ({ interfaceId, role }: Pick<LinkRow, 'interfaceId' | 'role'>) => (interfaceId === null ? {} : { interfaceId, ...(role === null ? {} : { role }) });
export const openInvites = (context: Accounts, email: string): LinkRow[] => context.data.links.openInvites(timeAt(context.clock())).filter((link) => link.email === email);
/** Needs a transaction. Replaces every other open invite for this address. */
export function addInvite(context: Accounts, actor: UserActor, { email, groupIds, byMail, interfaceId, role }: Wanted): NewLink {
  if (context.data.users.byEmail(email)) throw new AppError('conflict', 'Someone with this email address already has an account.', { path: ['email'] });
  needGroups(context, actor, groupIds);
  const may = interfaceId ? context.changes.mayBring(actor.userId, { interfaceId, role, groupIds }) : 'yes';
  if (may === 'tooMuch') throw new AppError('notAllowed', 'This would give someone rights that you do not have yourself');
  if (may === 'no') throw new AppError('conflict', 'This invite cannot be sent any more: the interface is gone, or its role was taken away. Share the interface again.');
  return keepInvite(context, actor, { email, userId: null, groupIds, byMail, interfaceId, role });
}
function needGroups(context: Accounts, actor: UserActor, groupIds: readonly Id<'group'>[]): void {
  if (groupIds.some((id) => !context.data.groups.byId(id))) throw missing();
  // The person has nothing yet. A new ID stands for someone without any rights.
  if (groupIds.length > 0) requireWithin(context, actor, { kind: 'membership', userId: newId('user'), groupIds });
}
/** Writes it, without asking whether it may be. `userId`: of the account that was set up for the person. */
export function keepInvite(context: Accounts, actor: UserActor, { email, userId, groupIds, byMail, interfaceId, role }: Wanted & Pick<LinkRow, 'userId'>): NewLink {
  if (byMail) needLinkAddress(context);
  const now = context.clock();
  const [id, link] = [newId('invite'), { secret: newSecret('invite'), expiresAt: timeAt(now, INVITE_VALID_FOR) }];
  context.data.links.dropInvitesFor(email);
  context.data.links.add({
    id, kind: 'invite', secretHash: hashSecret(link.secret), email, userId, groupIds, createdBy: actor.userId,
    createdAt: timeAt(now), expiresAt: link.expiresAt, bySelf: false, interfaceId, role,
  });
  if (byMail) context.data.mails.queue({ kind: 'invite', linkId: id }, timeAt(now));
  return link;
}

export function listInvites(context: Accounts, caller: Caller): Omit<InvitesAnswer, 'canJoin'> {
  const actor = requirePermission(context, caller, 'users.manage');
  const invites = context.data.links.openInvites(timeAt(context.clock())).flatMap(({ id, email, userId, groupIds, createdBy, expiresAt, interfaceId, role }) => {
    const user = userId && context.data.users.byId(userId);
    // They came in another way, or the account was suspended or removed.
    if (userId && !(user && isWaiting(context, user))) return [];
    return [{ id, email, account: user ? { id: user.id, name: user.name } : null, groupIds: user ? context.data.groups.ofUser(user.id) : groupIds, createdBy, expiresAt, mail: context.data.mails.ofLink(id),
      interface: interfaceId && context.changes.invitedTo(actor, interfaceId, role) }];
  });
  return { invites, canMail: linkAddress(context) !== null };
}
export function removeInvite(context: Accounts, caller: Caller, inviteId: Id<'invite'>): void {
  recorded(context, { userId: callerId(caller), action: 'removeInvite', targetId: inviteId, address: caller.address }, () => {
    requirePermission(context, caller, 'users.manage');
    if (!context.data.links.dropInvite(inviteId)) throw missing();
  });
}

/** `to`: the interface it leads into. Nothing about the base or who else is there. `hasAccount`: somebody with this address has to sign in for it. `name`: of the account that was set up for them. */
export function inviteInfo(context: Accounts, secret: string): { email: string; to: string | null; hasAccount: boolean; name: string | null } {
  const { email, interfaceId, userId } = inviteOf(context, secret);
  const user = context.data.users.byEmail(email);
  const to = interfaceId && context.changes.nameForInvited(interfaceId);
  if (userId) {
    // It may have been taken from them since.
    const opens = interfaceId !== null && context.access.can({ kind: 'user', userId, sessionId: newId('session') }, 'record.read', { level: 'interface', id: interfaceId }).allowed;
    return { email, to: opens ? to : null, hasAccount: false, name: user?.name ?? '' };
  }
  return { email, to, hasAccount: user !== null, name: null };
}

interface AcceptInvite { secret: string; name: string; password: string; address: string; device?: string | null }
export async function acceptInvite(context: Accounts, input: AcceptInvite): Promise<NewSession> {
  const { email } = openInvite(context, input.secret);
  if (providerRules(context).passwordsOff) throw new AppError('conflict', 'Nobody signs in with a password here. Accept the invite with one of the providers.');
  checkNewPassword(input.password, [email, input.name]);
  const passwordHash = await context.passwords.hash(input.password);
  return recorded(context, { userId: null, action: 'acceptInvite', address: input.address }, (note, about) => {
    const link = openInvite(context, input.secret);
    const { userId, details } = (link.userId ? moveIn : accountFromInvite)(context, link, { name: input.name, passwordHash });
    about(userId, userId);
    note(details);
    return openSession(context, userId, { address: input.address, device: input.device ?? null });
  });
}
/** Uses up the invite, makes the account and gives it what the invite brings, all or nothing. Needs a transaction. `passwordHash` empty: only a provider lets the person in. */
export function accountFromInvite(context: Accounts, invite: LinkRow, { name, passwordHash }: { name: string; passwordHash: string }): { userId: Id<'user'>; details: Record<string, unknown> } {
  const now = timeAt(context.clock());
  if (!context.data.links.use(invite.id, now)) throw missing();
  const userId = newId('user');
  context.data.users.add({ id: userId, email: invite.email, name: name.trim(), passwordHash, createdAt: now });
  for (const groupId of invite.groupIds) context.data.groups.join(groupId, userId);
  if (invite.interfaceId && invite.createdBy) context.changes.bring(invite.createdBy, userId, { interfaceId: invite.interfaceId, role: invite.role });
  return { userId, details: { invitedBy: invite.createdBy, groupIds: invite.groupIds, ...about(invite) } };
}

/** Also for somebody who has an account. */
export const inviteOf = (context: Accounts, secret: string): LinkRow => stillOpen(context, context.data.links.bySecretHash('invite', hashSecret(secret)));
export const inviteById = (context: Accounts, id: Id<'invite'>): LinkRow => stillOpen(context, context.data.links.byId('invite', id));
const openInvite = (context: Accounts, secret: string): LinkRow => forNew(context, inviteOf(context, secret));
/** For somebody who showed the secret before they went to the provider, and before it is mailed. */
export const openInviteAgain = (context: Accounts, id: Id<'invite'>): LinkRow => forNew(context, inviteById(context, id));
/** For somebody of whom it is proven that the address is theirs. null: none that still counts. */
export function openInviteFor(context: Accounts, email: string): LinkRow | null {
  const [link] = openInvites(context, email);
  if (!link) return null;
  try { return openInviteAgain(context, link.id); } catch (error) { if (error instanceof AppError) return null; throw error; }
}
function forNew(context: Accounts, link: LinkRow): LinkRow {
  if (link.userId === null && context.data.users.byEmail(link.email)) throw missing();
  return link;
}
/** Unknown, used, expired, or no longer possible: all the same to the outside. */
function stillOpen(context: Accounts, link: LinkRow | null): LinkRow {
  if (!link || link.usedAt || timeAt(context.clock()) >= link.expiresAt) throw missing();
  if (link.userId) { if (waitingFor(context, link)) return link; throw missing(); }
  const user = context.data.users.byEmail(link.email);
  if ((user && user.status !== 'active') || link.groupIds.some((id) => !context.data.groups.byId(id))) throw missing();
  // The inviter may have lost rights since, or a group may have got more. Without an account it is asked for someone who has nothing yet, as the person will be.
  const now = user ? context.data.groups.ofUser(user.id) : [];
  const change = link.groupIds.length > 0 ? { kind: 'membership', userId: user?.id ?? newId('user'), groupIds: [...new Set([...now, ...link.groupIds])] } as const : null;
  if (!link.createdBy || !stillAllowed(context, link.createdBy, change)) throw missing();
  const { interfaceId, role, groupIds } = link;
  if (interfaceId && context.changes.mayBring(link.createdBy, { interfaceId, role, groupIds }) !== 'yes') throw missing();
  return link;
}
