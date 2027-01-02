import { isLanguage, newId, speech, t } from '@toastable/shared';
import type { Id, SessionInfo, SessionView, ViewingAs } from '@toastable/shared';
import type { SessionRow } from '../data/accounts/sessions.ts';
import type { UserRow } from '../data/accounts/users.ts';
import { recorded } from './audit.ts';
import { HOUR, MINUTE, callerId, missing, signInNeeded, timeAt } from './context.ts';
import type { Accounts, Caller, Own, UserActor } from './context.ts';
import { requirePermission } from './permissions.ts';
import { csrfTokenOf, hashSecret, newSecret } from './secrets.ts';
import { currentSettings, needsSecondFactor } from './settings.ts';

/** `secret` belongs into the HttpOnly cookie, `csrfToken` to the app. The database only has the hash of the secret. */
export interface NewSession { userId: Id<'user'>; sessionId: Id<'session'>; secret: string; csrfToken: string; expiresAt: string }
/**
 * `totpSetup`: a second factor is required for everyone and this person has none yet. There is no `actor` then,
 * so no function that needs one can be called by mistake. Allowed are only `session`, `confirmPassword`, `startTotp`, `finishTotp` and `signOut`.
 */
export type ResolvedSession = { userId: Id<'user'>; sessionId: Id<'session'>; /** The password was entered within the last 10 minutes. */ confirmed: boolean } & ({ kind: 'full'; actor: UserActor } | { kind: 'totpSetup' });

const CONFIRMED_FOR = 10 * MINUTE;
const TOUCH_EVERY = MINUTE;

/** Call it in the transaction that decided to let the person in. */
export function openSession(context: Accounts, userId: Id<'user'>, from: { address: string | null; device: string | null; /** Who let the person in instead of a password. */ providerId?: Id<'provider'> }): NewSession {
  const now = context.clock();
  const secret = newSecret('session');
  const made: NewSession = {
    userId, sessionId: newId('session'), secret, csrfToken: csrfTokenOf(secret),
    expiresAt: timeAt(now, currentSettings(context).sessionMaxHours * HOUR),
  };
  context.data.sessions.add({
    id: made.sessionId, userId, secretHash: hashSecret(made.secret), createdAt: timeAt(now), expiresAt: made.expiresAt,
    address: from.address, device: from.device?.slice(0, 200) ?? null, providerId: from.providerId ?? null,
  });
  context.data.users.sawLanguage(userId, speech().language);
  return made;
}

/** Who is behind this cookie? null: nobody, any more. Call it for every request; it also notes that the session was used. */
export function resolveSession(context: Accounts, secret: string): ResolvedSession | null {
  const found = examine(context, context.data.sessions.bySecretHash(hashSecret(secret)));
  if (!found) return null;
  const { row, resolved } = found;
  if (!resolved) { context.data.sessions.remove(row.id); return null; }
  const now = context.clock();
  if (now.getTime() - Date.parse(row.lastUsedAt) >= TOUCH_EVERY) context.data.sessions.touch(row.id, timeAt(now));
  if (row.viewingAs && resolved.kind === 'full' && !resolved.actor.viewingAs) context.data.sessions.viewAs(row.id, null);
  return resolved;
}
/** The same answer without counting as use and without writing anything, for a connection that stays open while nobody does anything. */
export const lookAtSession = (context: Accounts, secret: string): ResolvedSession | null => examine(context, context.data.sessions.bySecretHash(hashSecret(secret)))?.resolved ?? null;
/** The same once more within a request that has shown its cookie. That one is worth nothing any more if the password was entered meanwhile, the session goes on. */
export const lookAgain = (context: Accounts, sessionId: Id<'session'>): ResolvedSession | null => examine(context, context.data.sessions.byId(sessionId))?.resolved ?? null;

/** All checks of a session, in one place. `resolved` is null if the row is still there but lets nobody in any more. */
function examine(context: Accounts, row: SessionRow | null): { row: SessionRow; resolved: ResolvedSession | null } | null {
  if (!row) return null;
  const user = context.data.users.byId(row.userId);
  if (user?.status !== 'active' || isOver(context, row)) return { row, resolved: null };
  const known = { userId: row.userId, sessionId: row.id, confirmed: isConfirmed(context, row) };
  if (mustSetUpTotp(context, user) && !cameWithSecondFactor(context, row)) return { row, resolved: { ...known, kind: 'totpSetup' } };
  const actor: UserActor = { kind: 'user', userId: row.userId, sessionId: row.id };
  const isViewing = row.viewingAs && mayView(context, actor, row.viewingAs);
  return { row, resolved: { ...known, kind: 'full', actor: isViewing && row.viewingAs ? { ...actor, viewingAs: row.viewingAs } : actor } };
}
export const mustSetUpTotp = (context: Accounts, user: UserRow): boolean => user.totpSecretEncrypted === null && needsSecondFactor(context, user.id) !== null;

/** Through a provider that checks one itself, as an admin said. An API token never comes that way. */
const cameWithSecondFactor = (context: Accounts, { providerId }: SessionRow): boolean => providerId !== null && context.data.sso.providers.byId(providerId)?.checksSecondFactor === true;

/** The settings of now count, so shorter times also end sessions that are already open. */
function isOver(context: Accounts, row: SessionRow): boolean {
  const now = context.clock().getTime();
  const { sessionIdleMinutes, sessionMaxHours } = currentSettings(context);
  return now >= Date.parse(row.expiresAt) || now >= Date.parse(row.createdAt) + sessionMaxHours * HOUR || now >= Date.parse(row.lastUsedAt) + sessionIdleMinutes * MINUTE;
}
const mayView = (context: Accounts, actor: UserActor, viewing: ViewingAs): boolean =>
  context.access.can(actor, 'access.manage', { level: 'base', id: viewing.baseId }).allowed && (viewing.userId === null || context.data.users.byId(viewing.userId)?.status === 'active');

/** The session and its person after waiting for something, for example a password hash. Both may be gone by then. */
export function requireOwn(context: Accounts, own: Own): { session: SessionRow; user: UserRow } {
  const session = context.data.sessions.byId(own.sessionId);
  const user = context.data.users.byId(own.userId);
  if (!session || session.userId !== own.userId || user?.status !== 'active' || isOver(context, session)) throw signInNeeded();
  return { session, user };
}

function isConfirmed(context: Accounts, { confirmedAt }: SessionRow): boolean {
  const age = confirmedAt ? context.clock().getTime() - Date.parse(confirmedAt) : Infinity;
  return age >= 0 && age < CONFIRMED_FOR;
}

/** After more was proven about the person, the old cookie is worth nothing. Same session, same end. */
export function renewSession(context: Accounts, session: SessionRow): NewSession {
  const secret = newSecret('session');
  context.data.sessions.renewSecret(session.id, hashSecret(secret));
  return { userId: session.userId, sessionId: session.id, secret, csrfToken: csrfTokenOf(secret), expiresAt: session.expiresAt };
}

/** Call it when roles, rules or groups of these people changed. Opens no transaction, so it fits into the one of the change. */
export function endSessionsOf(context: Pick<Accounts, 'data'>, userIds: Iterable<Id<'user'>>, exceptSessionId?: Id<'session'>): void {
  for (const userId of userIds) context.data.sessions.removeOfUser(userId, exceptSessionId);
}

/**
 * Everything that lets someone in through this account, now or later: sessions, API tokens, known browsers, reset links and invites that lead into it, and the
 * invites and reset links its owner made for others. Deleted, not only ignored: a stolen token must not work again after the account is restored.
 */
export function endAccess(context: Pick<Accounts, 'data'>, userId: Id<'user'>, exceptSessionId?: Id<'session'>): void {
  context.data.sessions.removeOfUser(userId, exceptSessionId);
  context.data.tokens.removeOfUser(userId);
  context.data.devices.removeOfUser(userId);
  context.data.links.dropResetsFor(userId);
  context.data.links.dropInvitesInto(userId);
  context.data.links.dropMadeBy(userId);
}

export function signOut(context: Accounts, own: Own): void {
  recorded(context, { userId: own.userId, action: 'signOut', address: own.address }, () => { context.data.sessions.remove(own.sessionId); });
}

export function listSessions(context: Accounts, caller: Caller, userId: Id<'user'>): SessionView[] {
  return openSessionsOf(context, userId, requirePermission(context, caller, 'users.manage').sessionId);
}
const openSessionsOf = (context: Accounts, userId: Id<'user'>, current: Id<'session'>): SessionView[] =>
  context.data.sessions.ofUser(userId).filter((row) => !isOver(context, row)).map(({ id, createdAt, lastUsedAt, expiresAt, address, device }) =>
    ({ id, createdAt, lastUsedAt, expiresAt, address, device, current: id === current }));
/** So that everyone can see for themselves whether someone else uses their account. */
export const listOwnSessions = (context: Accounts, own: Own): SessionView[] => openSessionsOf(context, own.userId, own.sessionId);
export function endOwnSession(context: Accounts, own: Own, sessionId: Id<'session'>): void {
  recorded(context, { userId: own.userId, action: 'endSession', targetId: own.userId, address: own.address }, () => {
    if (context.data.sessions.byId(sessionId)?.userId !== own.userId) throw missing();
    context.data.sessions.remove(sessionId);
  });
}
export function endSession(context: Accounts, caller: Caller, userId: Id<'user'>, sessionId: Id<'session'>): void {
  recorded(context, { userId: callerId(caller), action: 'endSession', targetId: userId, address: caller.address }, () => {
    requirePermission(context, caller, 'users.manage');
    if (context.data.sessions.byId(sessionId)?.userId !== userId) throw missing();
    context.data.sessions.remove(sessionId);
  });
}

/** Of a plan only where it is: the limits in it are for the server. */
const viewed = (context: Accounts, as: ViewingAs): SessionInfo['viewingAs'] => (as.userId === null ? { userId: null, baseId: as.baseId, interfaceId: as.interfaceId, name: '' }
  : { ...as, name: context.data.users.byId(as.userId)?.name ?? t('someone else') });
/** What the app shows about the signed-in person. */
export function sessionInfo(context: Accounts, resolved: ResolvedSession): Omit<SessionInfo, 'installed'> {
  const { session, user } = requireOwn(context, { ...resolved, address: null });
  const actor = resolved.kind === 'full' ? resolved.actor : null;
  const can = (permission: 'users.manage' | 'settings.manage') => actor !== null && context.access.can(actor, permission, null).allowed;
  return {
    user: { id: user.id, email: user.email, name: user.name, language: isLanguage(user.language) ? user.language : null },
    secondFactor: user.totpSecretEncrypted !== null, mustSetUpTotp: resolved.kind === 'totpSetup', recoveryCodesLeft: context.data.secondFactor.recoveryCodesLeft(user.id),
    confirmedUntil: session.confirmedAt ? timeAt(new Date(session.confirmedAt), CONFIRMED_FOR) : null,
    viewingAs: actor?.viewingAs ? viewed(context, actor.viewingAs) : null, canManageUsers: can('users.manage'), canManageSettings: can('settings.manage'),
    isRestoredCopy: can('settings.manage') && context.data.installation.isRestoredCopy(),
  };
}
