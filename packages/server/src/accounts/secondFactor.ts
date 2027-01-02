import { randomBytes } from 'node:crypto';
import { AppError } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import type { UserRow } from '../data/accounts/users.ts';
import { recorded } from './audit.ts';
import { callerId, missing, timeAt } from './context.ts';
import type { Accounts, Caller, Own } from './context.ts';
import { decrypt, encrypt } from './encryption.ts';
import { SLOWDOWNS, brake } from './limits.ts';
import type { Brake } from './limits.ts';
import { requirePermission, requireWithin } from './permissions.ts';
import { hashSecret } from './secrets.ts';
import { renewSession, requireOwn } from './sessions.ts';
import type { NewSession } from './sessions.ts';
import { isManager, needsSecondFactor } from './settings.ts';
import { base32, latestStep, matchingStep, totpLink } from './totp.ts';

const RECOVERY_CODES = 10;
const purpose = (userId: Id<'user'>) => `totp:${userId}`;

/** Shown once, for the QR code. Nothing changes until `finishTotp`; an app that is already set up keeps working until then. */
export function startTotp(context: Accounts, own: Own): { secret: string; link: string } {
  const { user } = requireOwn(context, own);
  const secret = randomBytes(20);
  context.data.sessions.setPendingTotp(own.sessionId, encrypt(context.encryptionKey, purpose(own.userId), secret.toString('base64url')));
  return { secret: base32(secret), link: totpLink(base32(secret), user.email) };
}

/** Turns it on, ends all other sessions and gives this one a new secret, so a session that could only do this becomes a full one. */
export function finishTotp(context: Accounts, own: Own, code: string): { recoveryCodes: string[]; session: NewSession } {
  return recorded(context, { userId: own.userId, action: 'totpOn', targetId: own.userId, address: own.address }, () => {
    const { session } = requireOwn(context, own);
    if (!session.totpPendingEncrypted) throw new AppError('conflict', 'Start the setup of the authenticator app again.');
    const secret = decrypt(context.encryptionKey, purpose(own.userId), session.totpPendingEncrypted);
    const step = matchingStep(Buffer.from(secret, 'base64url'), withoutSpaces(code), context.clock());
    if (step === null) throw new AppError('invalidValue', 'The code is not right. Check the clock of your phone and try the next one.', { path: ['code'] });
    const recoveryCodes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
    context.data.secondFactor.turnOn(own.userId, session.totpPendingEncrypted, step, recoveryCodes.map((one) => hashSecret(withoutSpaces(one))));
    context.data.sessions.setPendingTotp(session.id, null);
    context.data.sessions.removeOfUser(own.userId, session.id);
    return { recoveryCodes, session: renewSession(context, session) };
  });
}

export function removeTotp(context: Accounts, own: Own): void {
  recorded(context, { userId: own.userId, action: 'totpOff', targetId: own.userId, address: own.address }, () => {
    requireOwn(context, own);
    const need = needsSecondFactor(context, own.userId);
    if (need === 'everyone') throw new AppError('conflict', 'A second factor is required for everyone here.');
    if (need === 'outside') throw new AppError('conflict', 'Your account needs a second factor here.');
    if (need === 'internet') throw new AppError('conflict', 'This Toastable is on the internet, so whoever manages it needs a second factor.');
    context.data.secondFactor.turnOff(own.userId);
    context.data.sessions.removeOfUser(own.userId, own.sessionId);
  });
}

/** For someone who lost phone and recovery codes. Signs them out everywhere. */
export function removeSecondFactor(context: Accounts, caller: Caller, userId: Id<'user'>): void {
  recorded(context, { userId: callerId(caller), action: 'removeSecondFactor', targetId: userId, address: caller.address }, () => {
    const actor = requirePermission(context, caller, 'users.manage');
    const user = context.data.users.byId(userId);
    if (!user || user.status === 'removed') throw missing();
    requireWithin(context, actor, { kind: 'account', userId, action: 'removeSecondFactor' });
    context.data.secondFactor.turnOff(userId);
    context.data.sessions.removeOfUser(userId);
  });
}

/** Who may manage this installation or its people and signs in with a password alone, by email address. */
export const withoutSecondFactor = (context: Accounts): string[] => context.data.users.list().filter(({ id, status, totpSecretEncrypted }) => status === 'active' && totpSecretEncrypted === null
  && isManager(context, id)).map(({ email }) => email);
/** For an Owner who lost both and whom nobody else may help. Only for a command on the server machine. False: nobody has this address. */
export function removeSecondFactorOnServer(context: Accounts, email: string): boolean {
  const user = context.data.users.byEmail(email.trim().toLowerCase());
  if (!user) return false;
  recorded(context, { userId: null, action: 'removeSecondFactor', targetId: user.id }, (note) => {
    note({ onServer: true });
    context.data.secondFactor.turnOff(user.id);
    context.data.sessions.removeOfUser(user.id);
  });
  return true;
}

export type CodeResult = 'right' | 'wrong' | 'needed' | 'notSetUp';
/**
 * Checks and uses up a code from the app or a recovery code. Needs a transaction that is committed even when the code
 * is wrong, or the slow-down would forget the try. Call it only after the password was right.
 */
export function useCode(context: Accounts, user: UserRow, code: string | undefined, bucket: string): CodeResult {
  if (user.totpSecretEncrypted === null) return 'notSetUp';
  if (code === undefined) return 'needed';
  const brakes: Brake[] = [{ bucket, slowdown: SLOWDOWNS.code }];
  brake(context, brakes);
  if (!isRight(context, user, user.totpSecretEncrypted, withoutSpaces(code))) return 'wrong';
  context.data.limits.remove(bucket);
  return 'right';
}
function isRight(context: Accounts, user: UserRow, stored: string, code: string): boolean {
  const now = context.clock();
  if (!/^\d{6}$/.test(code)) return context.data.secondFactor.useRecoveryCode(user.id, hashSecret(code), timeAt(now));
  const step = matchingStep(Buffer.from(decrypt(context.encryptionKey, purpose(user.id), stored), 'base64url'), code, now);
  return step !== null && context.data.secondFactor.useStep(user.id, step, latestStep(now));
}

/** 120 random bits in four groups. With this many, a fast hash is enough (OWASP asks for 112). */
const newRecoveryCode = (): string => (base32(randomBytes(15)).match(/.{6}/g) ?? []).join('-');
const withoutSpaces = (code: string): string => code.toUpperCase().replace(/[\s-]/g, '');
