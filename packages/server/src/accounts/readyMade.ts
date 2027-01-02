import { AppError, newId } from '@toastable/shared';
import type { Id, NewLink } from '@toastable/shared';
import type { LinkRow } from '../data/accounts/links.ts';
import type { UserRow } from '../data/accounts/users.ts';
import { missing, timeAt } from './context.ts';
import type { Accounts, UserActor } from './context.ts';
import { keepInvite } from './invites.ts';
import { stillAllowed } from './permissions.ts';
import { hasPassword } from './ways.ts';

/**
 * Accounts that somebody who manages people set up for others, for example for clients. Such an account is there at once, with its groups and roles, and can be chosen in
 * records. Nobody can sign in to it before the person chose a password, or came with a provider. An invite with their ID (`userId`) leads them there.
 */
export function setUpAccount(context: Accounts, email: string, name: string): UserRow {
  if (context.data.users.byEmail(email)) throw new AppError('conflict', 'Someone with this email address already has an account.', { path: ['email'] });
  const id = newId('user');
  context.data.users.add({ id, email, name: name.trim(), passwordHash: '', createdAt: timeAt(context.clock()) });
  const made = context.data.users.byId(id);
  if (!made) throw missing();
  return made;
}
/** Nobody has come in yet. */
export const isWaiting = (context: Pick<Accounts, 'data'>, user: UserRow): boolean => user.status === 'active' && !hasPassword(user) && context.data.sso.ties.ofUser(user.id).length === 0;

/** What the person has was given to the account already, so the invite brings none of it. `interfaceId`: where they land. */
export const inviteToAccount = (context: Accounts, actor: UserActor, user: UserRow, { interfaceId, byMail }: { interfaceId: Id<'interface'> | null; byMail: boolean }): NewLink =>
  keepInvite(context, actor, { email: user.email, userId: user.id, groupIds: [], interfaceId, role: null, byMail });

/** Whoever holds the link gets everything that the account has by now. So whoever made it must be allowed to hand it out as they would a link for a new password. */
export function waitingFor(context: Accounts, link: LinkRow): UserRow | null {
  const user = link.userId && context.data.users.byId(link.userId);
  return user && user.email === link.email && isWaiting(context, user) && link.createdBy && stillAllowed(context, link.createdBy, { kind: 'account', userId: user.id, action: 'resetLink' }) ? user : null;
}
/** Uses up the invite. `passwordHash` null: the person comes with a provider, which whoever calls this connects. Needs a transaction. */
export function moveIn(context: Accounts, link: LinkRow, { name, passwordHash }: { name: string | null; passwordHash: string | null }): { userId: Id<'user'>; details: Record<string, unknown> } {
  const user = waitingFor(context, link);
  if (!user || !context.data.links.use(link.id, timeAt(context.clock()))) throw missing();
  const chosen = name?.trim();
  if (chosen && chosen !== user.name) context.data.users.rename(user.id, chosen);
  if (passwordHash !== null) context.data.users.setPassword(user.id, passwordHash);
  // From now on the account belongs to the person, and no older link may change its password.
  context.data.links.dropResetsFor(user.id);
  return { userId: user.id, details: { invitedBy: link.createdBy, wasSetUp: true } };
}
