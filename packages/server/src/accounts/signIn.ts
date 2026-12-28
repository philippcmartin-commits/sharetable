import { AppError } from '@sharetable/shared';
import type { UserRow } from '../data/accounts/users.ts';
import { addressKey } from './addresses.ts';
import { writeAudit } from './audit.ts';
import { DAY, signInNeeded, timeAt } from './context.ts';
import type { Accounts, Own } from './context.ts';
import { SLOWDOWNS, brake, release, succeeded } from './limits.ts';
import type { Brake, Taken } from './limits.ts';
import { hashSecret, newSecret } from './secrets.ts';
import { useCode } from './secondFactor.ts';
import type { CodeResult } from './secondFactor.ts';
import { openSession, renewSession, requireOwn } from './sessions.ts';
import type { NewSession } from './sessions.ts';
import { maySignInWithPassword } from './ways.ts';

export interface SignIn {
  email: string; password: string; code?: string | undefined; address: string;
  /** Name of the browser, for the list of sessions. */ device?: string | null;
  /** From the long-lived cookie that an earlier sign-in set. */ deviceSecret?: string | undefined;
  /** The session cookie the browser already has. That session ends. */ oldSecret?: string | undefined;
}
/** `deviceSecret` belongs into its own HttpOnly cookie that stays after signing out. */
type SignedIn = NewSession & { deviceSecret: string };

export const DEVICE_KNOWN_FOR = 365 * DAY;
const DEVICES_PER_USER = 20;
export const normalEmail = (email: string): string => email.trim().toLowerCase();
/** The address itself does not go into the table of counters. */
const accountBucket = (email: string): string => `signIn:account:${hashSecret(normalEmail(email))}`;

/** One text for unknown address, wrong password, suspended account, and for whoever has to come through a provider: it must not say that the password was right. */
const refused = () => new AppError('notSignedIn', 'Email address or password is wrong.');
const codeNeeded = () => new AppError('secondFactorNeeded', 'Enter the code from your authenticator app.');
const codeWrong = () => new AppError('secondFactorNeeded', 'The code is wrong or was already used.');

export async function signIn(context: Accounts, input: SignIn): Promise<SignedIn> {
  const found = context.data.users.byEmail(normalEmail(input.email));
  const device = input.deviceSecret ? hashSecret(input.deviceSecret) : null;
  // Asked for unknown addresses too, so the answer takes the same time.
  const knownDevice = device && context.data.devices.isKnown(found?.id ?? 'usr', device, timeAt(context.clock(), -DEVICE_KNOWN_FOR)) ? device : null;
  const brakes = brake(context, brakesFor(input, knownDevice));
  const right = await unlessBroken(context, brakes, () => context.passwords.verify(found?.passwordHash ?? null, input.password));
  if (!found || !right || found.status !== 'active' || !maySignInWithPassword(context, found.id)) {
    failed(context, found, input.address, !found ? 'unknownAddress' : !right ? 'password' : found.status === 'active' ? 'onlyWithProvider' : found.status);
    throw refused();
  }
  const newHash = context.passwords.isOutdated(found.passwordHash) ? await context.passwords.hash(input.password) : null;

  // Wrong codes are returned, not thrown: a rollback would forget the try.
  const result = await unlessBroken(context, brakes, () => context.data.transaction((): SignedIn | Exclude<CodeResult, 'right' | 'notSetUp'> | 'changed' => {
    const user = context.data.users.byId(found.id);
    if (user?.status !== 'active' || user.passwordHash !== found.passwordHash || !maySignInWithPassword(context, user.id)) return 'changed';
    const code = useCode(context, user, input.code, `code:${user.id}${knownDevice ? `:${knownDevice}` : ''}`);
    if (code === 'needed') release(context, brakes);
    if (code === 'needed' || code === 'wrong') return code;
    succeeded(context, brakes);
    if (newHash) context.data.users.setPassword(user.id, newHash);
    const old = input.oldSecret ? context.data.sessions.bySecretHash(hashSecret(input.oldSecret)) : null;
    if (old) context.data.sessions.remove(old.id);
    const session = openSession(context, user.id, { address: input.address, device: input.device ?? null });
    writeAudit(context, { userId: user.id, action: 'signIn', targetId: user.id, address: input.address, details: { result: 'done', secondFactor: code === 'right' } });
    return { ...session, deviceSecret: rememberDevice(context, user, knownDevice ? input.deviceSecret : undefined) };
  }));
  if (typeof result !== 'string') return result;
  if (result === 'needed') throw codeNeeded();
  failed(context, found, input.address, result === 'wrong' ? 'code' : 'changed');
  throw result === 'wrong' ? codeWrong() : refused();
}

/** A wrong guess is returned. What is thrown (busy, too many codes, session gone) was none, so the try is taken back. */
async function unlessBroken<T>(context: Accounts, brakes: readonly Taken[], work: () => T | Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { release(context, brakes); throw error; }
}

/** The own counter of a known browser keeps strangers from locking someone out, also when they share an address with them. */
function brakesFor(input: SignIn, knownDevice: string | null): Brake[] {
  if (knownDevice) return [{ bucket: `signIn:device:${knownDevice}`, slowdown: SLOWDOWNS.device, personal: true }];
  const [account, { own, network }] = [accountBucket(input.email), addressKey(input.address)];
  const fromHere: Brake = { bucket: `${account}:${own}`, slowdown: SLOWDOWNS.accountAtAddress, personal: true };
  return [
    fromHere, { bucket: `signIn:address:${own}`, slowdown: SLOWDOWNS.address },
    ...(network ? [{ bucket: `signIn:network:${network}`, slowdown: SLOWDOWNS.network }] : []),
    { bucket: account, slowdown: SLOWDOWNS.account, unlessFreeIn: fromHere },
  ];
}
/** After a new password was set with a link, the person can sign in at once. */
export function forgetFailures(context: Accounts, user: UserRow): void {
  context.data.limits.removeStartingWith(accountBucket(user.email));
}
function rememberDevice(context: Accounts, user: UserRow, known: string | undefined): string {
  const now = timeAt(context.clock());
  if (known) { context.data.devices.touch(hashSecret(known), now); return known; }
  const secret = newSecret('device');
  context.data.devices.add(user.id, hashSecret(secret), now, DEVICES_PER_USER);
  return secret;
}
/** Nobody has proven who they are, so they are not named as the acting user. The typed address is left out: it is sometimes a password. */
function failed(context: Accounts, user: UserRow | null, address: string, reason: string): void {
  writeAudit(context, { userId: null, action: 'signIn', targetId: user?.id ?? null, address, details: { result: 'failed', reason } });
}

/** Password, and the code if there is an authenticator app, before a sensitive change. The session gets a new secret. */
export async function confirmPassword(context: Accounts, own: Own, password: string, code?: string): Promise<NewSession> {
  const before = requireOwn(context, own).user;
  const brakes = brake(context, [{ bucket: `confirm:${own.sessionId}`, slowdown: SLOWDOWNS.confirm, personal: true }]);
  const wrong = () => writeAudit(context, { userId: own.userId, action: 'confirmPassword', targetId: own.userId, address: own.address, details: { result: 'failed' } });
  if (!await unlessBroken(context, brakes, () => context.passwords.verify(before.passwordHash, password))) { wrong(); throw new AppError('passwordNeeded', 'The password is wrong.'); }
  const result = await unlessBroken(context, brakes, () => context.data.transaction((): NewSession | 'needed' | 'wrong' | 'changed' => {
    const { session, user } = requireOwn(context, own);
    if (user.passwordHash !== before.passwordHash) return 'changed';
    const checked = useCode(context, user, code, `code:${user.id}:${own.sessionId}`);
    if (checked === 'needed') release(context, brakes);
    if (checked === 'needed' || checked === 'wrong') return checked;
    succeeded(context, brakes);
    context.data.sessions.confirm(session.id, timeAt(context.clock()));
    return renewSession(context, session);
  }));
  if (typeof result !== 'string') return result;
  if (result === 'needed') throw codeNeeded();
  wrong();
  throw result === 'wrong' ? codeWrong() : signInNeeded();
}
