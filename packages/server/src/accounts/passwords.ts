import { AppError, newId } from '@sharetable/shared';
import type { Id, NewLink } from '@sharetable/shared';
import type { LinkRow } from '../data/accounts/links.ts';
import type { UserRow } from '../data/accounts/users.ts';
import { recorded } from './audit.ts';
import { HOUR, callerId, missing, timeAt } from './context.ts';
import type { Accounts, Caller, Own } from './context.ts';
import { checkNewPassword } from './passwordRules.ts';
import { requirePermission, requireWithin, stillAllowed } from './permissions.ts';
import { hashSecret, newSecret } from './secrets.ts';
import { endAccess, renewSession, requireOwn } from './sessions.ts';
import type { NewSession } from './sessions.ts';
import { forgetFailures, normalEmail } from './signIn.ts';
import { dropOwnTies, forgottenWay, needLinkAddress, newPasswordByMail, tellPasswordChanged } from './ways.ts';

const RESET_VALID_FOR = HOUR;

/**
 * Ends all other sessions and every open reset link for the person. This session gets a new secret, in case someone else has the cookie too.
 * With `removeAccess` everything else goes that lets anyone in through this account (`endAccess`). The route asks for the old password first (`confirm`).
 */
export async function changePassword(context: Accounts, own: Own, password: string, removeAccess = false): Promise<NewSession> {
  const { user } = requireOwn(context, own);
  checkNewPassword(password, [user.email, user.name]);
  const hash = await context.passwords.hash(password);
  return recorded(context, { userId: own.userId, action: 'changePassword', targetId: own.userId, address: own.address }, (note) => {
    const { session } = requireOwn(context, own);
    context.data.users.setPassword(own.userId, hash);
    if (removeAccess) { endAccess(context, own.userId, own.sessionId); dropOwnTies(context, own.userId); note({ accessRemoved: true }); }
    context.data.links.dropResetsFor(own.userId);
    context.data.sessions.removeOfUser(own.userId, own.sessionId);
    tellPasswordChanged(context, own.userId);
    return renewSession(context, session);
  });
}

/** For someone who forgot the password. Refused if that person has rights the caller lacks. */
export function createResetLink(context: Accounts, caller: Caller, userId: Id<'user'>, byMail = false): NewLink {
  return recorded(context, { userId: callerId(caller), action: 'createResetLink', targetId: userId, address: caller.address }, (note) => {
    if (byMail) note({ byMail });
    const actor = requirePermission(context, caller, 'users.manage');
    const user = context.data.users.byId(userId);
    if (!user || user.status === 'removed') throw missing();
    if (user.status !== 'active') throw new AppError('conflict', 'This account is suspended. Restore it first.');
    requireWithin(context, actor, { kind: 'account', userId, action: 'resetLink' });
    if (byMail) needLinkAddress(context);
    return addResetLink(context, user, actor.userId, byMail);
  });
}

/**
 * For an Owner whose password nobody else may reset. Only for a command on the server machine, never for a route:
 * whoever can start it can read the whole database anyway. null: nobody active has this address.
 */
export function createResetCodeOnServer(context: Accounts, email: string): NewLink | null {
  const user = context.data.users.byEmail(normalEmail(email));
  if (user?.status !== 'active') return null;
  return recorded(context, { userId: null, action: 'createResetLink', targetId: user.id }, (note) => {
    note({ onServer: true });
    return addResetLink(context, user, null);
  });
}
/** After `forgottenWay` said so, for the mail that is sent now. Those from an admin stay: otherwise any stranger could cancel them by asking. Needs a transaction. */
export function addForgottenLink(context: Accounts, user: UserRow): NewLink {
  context.data.links.dropOwnResetsFor(user.id);
  return addReset(context, user, null, true);
}
function addResetLink(context: Accounts, user: UserRow, createdBy: Id<'user'> | null, byMail = false): NewLink {
  context.data.links.dropResetsFor(user.id);
  const { id, ...link } = addReset(context, user, createdBy, false);
  if (byMail) context.data.mails.queue({ kind: 'newPassword', userId: user.id, linkId: id }, timeAt(context.clock()));
  return link;
}
function addReset(context: Accounts, user: UserRow, createdBy: Id<'user'> | null, bySelf: boolean): NewLink & { id: Id<'invite'> } {
  const now = context.clock();
  const link = { id: newId('invite'), secret: newSecret('reset'), expiresAt: timeAt(now, RESET_VALID_FOR) };
  context.data.links.add({
    id: link.id, kind: 'reset', secretHash: hashSecret(link.secret), email: user.email, userId: user.id, groupIds: [], createdBy,
    createdAt: timeAt(now), expiresAt: link.expiresAt, bySelf,
  });
  return link;
}

/**
 * Signs the person out everywhere and opens no session: whoever has an authenticator app still needs it to sign in.
 * Everything else goes too that someone who had got into the account may have made to come back (`endAccess`).
 */
export async function resetPassword(context: Accounts, input: { secret: string; password: string; address: string }): Promise<void> {
  const { user: before } = openReset(context, input.secret);
  checkNewPassword(input.password, [before.email, before.name]);
  const hash = await context.passwords.hash(input.password);
  recorded(context, { userId: null, action: 'resetPassword', address: input.address }, (note, about) => {
    const { link, user } = openReset(context, input.secret);
    if (!context.data.links.use(link.id, timeAt(context.clock()))) throw missing();
    context.data.users.setPassword(user.id, hash);
    endAccess(context, user.id);
    dropOwnTies(context, user.id);
    forgetFailures(context, user);
    about(user.id, user.id);
    note(link.bySelf ? { forgotten: true } : { linkFrom: link.createdBy });
    tellPasswordChanged(context, user.id);
  });
}
interface OpenReset { link: LinkRow; user: UserRow }
const openReset = (context: Accounts, secret: string): OpenReset => stillOpen(context, context.data.links.bySecretHash('reset', hashSecret(secret)));
/** Before it is mailed. */
export const openResetAgain = (context: Accounts, id: Id<'invite'>): OpenReset => stillOpen(context, context.data.links.byId('reset', id));
function stillOpen(context: Accounts, link: LinkRow | null): OpenReset {
  if (!link || link.usedAt || !link.userId || timeAt(context.clock()) >= link.expiresAt) throw missing();
  const user = context.data.users.byId(link.userId);
  if (user?.status !== 'active') throw missing();
  // The rights of either person may have changed within the hour.
  if (link.createdBy && !stillAllowed(context, link.createdBy, { kind: 'account', userId: user.id, action: 'resetLink' })) throw missing();
  // Within the hour the person may have got rights with which this way is closed to them, or an admin may have ended passwords.
  if (link.bySelf && (forgottenWay(context, user) !== 'link' || !newPasswordByMail(context))) throw missing();
  return { link, user };
}
