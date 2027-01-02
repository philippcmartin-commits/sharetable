import { AppError, nameSchema, newId, phrase } from '@toastable/shared';
import type { Id, Said, SsoFinished, TieWay } from '@toastable/shared';
import { writeAudit } from '../accounts/audit.ts';
import { timeAt } from '../accounts/context.ts';
import type { Accounts } from '../accounts/context.ts';
import { accountFromInvite, inviteById, openInviteFor } from '../accounts/invites.ts';
import { isWaiting, moveIn } from '../accounts/readyMade.ts';
import { hashSecret } from '../accounts/secrets.ts';
import { useCode } from '../accounts/secondFactor.ts';
import { endSessionsOf, lookAtSession, openSession, renewSession, requireOwn } from '../accounts/sessions.ts';
import type { NewSession } from '../accounts/sessions.ts';
import { giveInvite, needFit } from '../accounts/takenInvites.ts';
import type { LinkRow } from '../data/accounts/links.ts';
import type { StoredProvider } from '../data/accounts/ssoProviders.ts';
import type { Proven, Returning, StartKind } from '../data/accounts/ssoStarts.ts';
import type { UserRow } from '../data/accounts/users.ts';
import type { Sso } from './context.ts';
import { backWith } from './starts.ts';
import { whose } from './whose.ts';

interface Finishing { browserSecret: string | undefined; /** The session cookie the browser already has. */ sessionSecret: string | undefined; code?: string | undefined; address: string; device: string }
interface Finished { did: SsoFinished['did']; /** null: the session goes on as it was. */ session: NewSession | null }
/** `reason`: for the audit log. `again`: only a code is missing, so what was begun still counts. */
interface Refusal { reason: string; error: AppError; userId?: Id<'user'>; again?: true }
interface Way { accounts: Accounts; provider: StoredProvider; start: Returning; proven: Proven; input: Finishing }

const ACTIONS: Record<StartKind, string> = { signIn: 'signIn', invite: 'acceptInvite', tie: 'addTie', confirm: 'confirmWithProvider' };
/** One text for whoever is unknown here, suspended or removed, and for whoever has to connect the provider first: it must not say which. */
const NOBODY = phrase('Nobody here is connected with this account. Ask an admin for an invite, or sign in with your password and connect it in “Your account”.');
const refusal = (reason: string, said: Said, code: 'notSignedIn' | 'conflict' | 'passwordNeeded' = 'conflict'): Refusal => ({ reason, error: new AppError(code, said) });

/** Does what was begun, after the provider has said who it is. Everything is decided now and not when it began: people, rights and providers may have changed. */
export function finish({ accounts }: Pick<Sso, 'accounts'>, input: Finishing): Finished {
  const start = backWith(accounts, input.browserSecret);
  const result = accounts.data.transaction((): Finished | Refusal => {
    const done = start ? decided(accounts, start, input) : refusal('notStarted', phrase('This sign-in is over. Start again.'), 'notSignedIn');
    if (start && !('again' in done)) accounts.data.sso.starts.remove(start.stateHash);
    if ('reason' in done && done.reason !== 'codeNeeded') {
      const provider = start && accounts.data.sso.providers.byId(start.providerId);
      writeAudit(accounts, {
        userId: start?.userId ?? null, action: ACTIONS[start?.kind ?? 'signIn'], targetId: done.userId ?? start?.userId ?? null, address: input.address,
        details: { result: 'failed', reason: done.reason, ...(provider ? { provider: provider.name } : {}) },
      });
    }
    return done;
  });
  if ('reason' in result) throw result.error;
  return result;
}

function decided(accounts: Accounts, start: Returning, input: Finishing): Finished | Refusal {
  const provider = accounts.data.sso.providers.byId(start.providerId);
  // Another issuer or secret: what was proven is worth nothing any more.
  if (!provider || provider.revision !== start.providerRevision) return refusal('changed', phrase('The provider was changed meanwhile. Start again.'), 'notSignedIn');
  if (!start.proven) return refusal(start.problem ?? 'unknown', phrase('{provider} didn’t let you in, or its answer was not right. Try again. If it stays like this, tell an admin.', { provider: provider.name }), 'notSignedIn');
  return { signIn, invite, tie, confirm }[start.kind]({ accounts, provider, start, proven: start.proven, input });
}

function signIn(way: Way): Finished | Refusal {
  const { accounts, provider, proven, input } = way;
  const found = whose(accounts, provider, proven);
  if ('refused' in found) return refusal(found.refused, NOBODY, 'notSignedIn');
  if ('newEmail' in found) {
    const [before = ''] = found.newEmail.split('@');
    const name = nameSchema(120).safeParse(proven.name).data ?? before;
    // Only with the word of the provider for this very address. That an admin trusts all of its addresses makes an account, but hands out nothing that somebody else was promised.
    const waiting = proven.emailVerified ? openInviteFor(accounts, found.newEmail) : null;
    const userId = waiting ? withInvite(way, waiting, name) : newId('user');
    if (!waiting) accounts.data.users.add({ id: userId, email: found.newEmail, name, passwordHash: '', createdAt: timeAt(accounts.clock()) });
    connect(way, userId, 'address');
    return letIn(way, userId, { newAccount: true });
  }
  const { user, tie } = found;
  const code = codeOf(way, user, `code:${user.id}`);
  if (typeof code !== 'boolean') return code;
  if (tie) accounts.data.sso.ties.used(tie.id, proven.email, timeAt(accounts.clock()));
  else connect(way, user.id, 'address');
  return letIn(way, user.id, { secondFactor: code });
}

function withInvite({ accounts, provider, input }: Way, waiting: LinkRow, name: string): Id<'user'> {
  const { userId, details } = accountFromInvite(accounts, waiting, { name, passwordHash: '' });
  writeAudit(accounts, { userId, action: 'acceptInvite', targetId: userId, address: input.address, details: { result: 'done', provider: provider.name, ...details } });
  return userId;
}

function invite(way: Way): Finished | Refusal {
  const { accounts, start } = way;
  let link;
  try { link = inviteById(accounts, start.inviteId as Id<'invite'>); } catch (error) { if (error instanceof AppError) return { reason: 'invite', error }; throw error; }
  if (!link.userId && accounts.data.users.byEmail(link.email)) return inviteForAccount(way, link);
  const taken = freeForNew(way);
  if (taken) return taken;
  const { userId, details } = link.userId ? moveIn(accounts, link, { name: start.name, passwordHash: null }) : accountFromInvite(accounts, link, { name: start.name ?? link.email, passwordHash: '' });
  connect(way, userId, 'invite');
  return letIn(way, userId, details);
}

/** The address has an account by now. The provider has to lead to this very account, as when signing in. */
function inviteForAccount(way: Way, link: LinkRow): Finished | Refusal {
  const { accounts, provider, proven } = way;
  const found = whose(accounts, provider, proven);
  if (!('user' in found) || found.user.email !== link.email) return refusal('refused' in found ? found.refused : 'otherAccount', NOBODY, 'notSignedIn');
  const { user, tie } = found;
  const code = codeOf(way, user, `code:${user.id}`);
  if (typeof code !== 'boolean') return code;
  // Asked before anything is written, because a refusal is recorded in the same transaction.
  try { needFit(accounts, link, user.id); } catch (error) { if (error instanceof AppError) return { reason: 'invite', error }; throw error; }
  if (tie) accounts.data.sso.ties.used(tie.id, proven.email, timeAt(accounts.clock()));
  else connect(way, user.id, 'address');
  const details = giveInvite(accounts, link, user.id);
  endSessionsOf(accounts, [user.id]);
  return letIn(way, user.id, { secondFactor: code, ...details }, 'takeInvite');
}

/** Only for the session that asked. The page has its cookie again: this request comes from the app itself. */
function sessionOf({ accounts, start, input }: Way): ReturnType<typeof requireOwn> | null {
  const session = input.sessionSecret === undefined ? null : lookAtSession(accounts, input.sessionSecret);
  if (!session || session.sessionId !== start.sessionId || session.userId !== start.userId) return null;
  return requireOwn(accounts, { ...session, address: null });
}
const otherSession = (): Refusal => refusal('otherSession', phrase('You are not signed in any more as you were when you began. Start again.'), 'notSignedIn');

function tie(way: Way): Finished | Refusal {
  const own = sessionOf(way);
  if (!own) return otherSession();
  const taken = freeForNew(way, own.user.id);
  if (taken) return taken;
  connect(way, own.user.id, 'self');
  return { did: 'tie', session: null };
}

function confirm(way: Way): Finished | Refusal {
  const { accounts, provider, start, proven } = way;
  const own = sessionOf(way);
  if (!own) return otherSession();
  if (accounts.data.sso.ties.find(provider.id, proven.subject)?.userId !== own.user.id) return refusal('otherAccount', phrase('This is not the account that is connected with yours.'), 'passwordNeeded');
  if (proven.authTime === null) {
    return refusal('noTime', phrase('{provider} doesn’t say when you signed in there, so it can’t be used for this. Ask an admin for a link to set a password, and use that.', { provider: provider.name }));
  }
  // The provider counts in whole seconds.
  if (proven.authTime < Math.floor(Date.parse(start.startedAt) / 1000) * 1000) {
    return refusal('signedInBefore', phrase('{provider} let you through without asking who you are. Sign out there and try again.', { provider: provider.name }), 'passwordNeeded');
  }
  const code = codeOf(way, own.user, `code:${own.user.id}:${own.session.id}`);
  if (typeof code !== 'boolean') return code;
  accounts.data.sessions.confirm(own.session.id, timeAt(accounts.clock()));
  return { did: 'confirm', session: renewSession(accounts, own.session) };
}

/** Our own second factor, unless an admin said that the provider checks one. True: asked for and right. */
function codeOf({ accounts, provider, input }: Way, user: UserRow, bucket: string): boolean | Refusal {
  if (provider.checksSecondFactor) return false;
  const result = useCode(accounts, user, input.code, bucket);
  if (result === 'needed') return { reason: 'codeNeeded', error: new AppError('secondFactorNeeded', 'Enter the code from your authenticator app.'), again: true };
  if (result === 'wrong') return { reason: 'secondFactor', error: new AppError('secondFactorNeeded', 'The code is wrong or was already used.'), again: true, userId: user.id };
  return result === 'right';
}

/** Whether this account of the provider belongs to nobody here yet. That of somebody who was removed is free again: an invite, or the password of another account, counts more. */
function freeForNew({ accounts, provider, proven }: Way, own?: Id<'user'>): Refusal | null {
  const { users, sso: { ties } } = accounts.data;
  const old = ties.find(provider.id, proven.subject);
  if (!old) return null;
  if (old.userId === own) return refusal('alreadyConnected', phrase('This account is connected with yours already.'));
  if (users.byId(old.userId)?.status !== 'removed') return refusal('connectedWithAnother', phrase('This account of the provider is connected with somebody else here.'));
  ties.remove(old.id);
  return null;
}
function connect({ accounts, provider, proven, input }: Way, userId: Id<'user'>, via: TieWay): void {
  // An account that was set up has its person now. Otherwise the link would work again once the provider is gone.
  accounts.data.links.dropInvitesInto(userId);
  const user = accounts.data.users.byId(userId);
  if (user && isWaiting(accounts, user)) accounts.data.links.dropResetsFor(userId);
  accounts.data.sso.ties.add({ id: newId('tie'), providerId: provider.id, subject: proven.subject, userId, email: proven.email?.slice(0, 254) ?? null, via, createdAt: timeAt(accounts.clock()) });
  writeAudit(accounts, { userId, action: 'addTie', targetId: userId, address: input.address, details: { result: 'done', provider: provider.name, via } });
}
/** A new session starts without the 10 minutes after a password: the provider may have let the person through without asking. */
function letIn({ accounts, provider, start, input }: Way, userId: Id<'user'>, details: Record<string, unknown>, action = ACTIONS[start.kind]): Finished {
  const old = input.sessionSecret === undefined ? null : accounts.data.sessions.bySecretHash(hashSecret(input.sessionSecret));
  if (old) accounts.data.sessions.remove(old.id);
  writeAudit(accounts, { userId, action, targetId: userId, address: input.address, details: { result: 'done', provider: provider.name, ...details } });
  return { did: start.kind, session: openSession(accounts, userId, { address: input.address, device: input.device, providerId: provider.id }) };
}
