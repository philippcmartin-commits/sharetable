import { AppError } from '@toastable/shared';
import type { AccountRouteName, CsrfToken, Id, IdKind, InstalledVersion } from '@toastable/shared';
import * as accounts from '../accounts/index.ts';
import type { Accounts, Caller, NewSession, Own } from '../accounts/index.ts';
import { SessionAnswer } from '../http/answers.ts';
import type { Ports, SignedIn } from '../http/ports.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { watchedAccounts } from './watched.ts';

type Name = AccountRouteName | 'listTokens' | 'createToken' | 'updateToken' | 'removeToken' | 'startViewAs' | 'stopViewAs';

/** Who is behind a request. */
export function accountPorts(context: Accounts): Pick<Ports, 'session' | 'sessionAgain' | 'csrfMatches' | 'token' | 'audit' | 'together'> {
  return {
    session: (secret) => signedIn(accounts.resolveSession(context, secret)),
    sessionAgain: (id) => signedIn(accounts.lookAgain(context, id)),
    csrfMatches: accounts.csrfMatches,
    token: (secret) => accounts.resolveToken(context, secret),
    audit: (entry) => accounts.writeAudit(context, entry),
    together: context.data.together,
  };
}

/** For open connections: who is behind this cookie, without counting as use. */
export const sessionLook = (context: Accounts) => (secret: string): SignedIn | null => signedIn(accounts.lookAtSession(context, secret));
function signedIn(found: accounts.ResolvedSession | null): SignedIn | null {
  if (!found) return null;
  const { userId, sessionId, confirmed } = found;
  return { actor: found.kind === 'full' ? found.actor : { kind: 'user', userId, sessionId }, confirmed, mustSetUpSecondFactor: found.kind === 'totpSetup' };
}

interface Mails { /** Some wait and somebody waits for them. */ send(): void; ask(asked: { email: string; address: string }): void }
const NO_MAILS: Mails = { send: () => {}, ask: () => {} };

/** `installedFor`: see `updates.ts`. `joinLink`: with this invite in it, see `../network/join.ts`. */
export function accountHandlers(context: Accounts, installedFor: (asking: Pick<HandlerInput, 'actor' | 'door'>) => InstalledVersion | null = () => null, mails = NO_MAILS,
  joinLink: (secret: string) => string | null = () => null, canLook = false): Pick<Handlers, Name> {
  const watched = (input: Pick<HandlerInput, 'auditItself' | 'auditWritten'>): Accounts => watchedAccounts(context, input);
  const secondsUntil = (time: string): number => Math.max(0, Math.floor((Date.parse(time) - context.clock().getTime()) / 1000));
  /** `secret` only goes into the cookie, never into the body. */
  const opened = <Body extends object = object>(session: NewSession & { deviceSecret?: string }, body: Body = {} as Body): SessionAnswer<CsrfToken & Body> => new SessionAnswer(
    session.secret, secondsUntil(session.expiresAt), { csrfToken: session.csrfToken, ...body },
    session.deviceSecret === undefined ? null : { secret: session.deviceSecret, maxAgeSeconds: accounts.DEVICE_KNOWN_FOR / 1000 },
  );
  return {
    setupState: () => accounts.setupState(context, canLook),
    setup: async (input) => opened(await accounts.setup(watched(input), { ...input.body, address: input.address, device: input.device })),
    signIn: async (input) => opened(await accounts.signIn(watched(input), {
      ...input.body, address: input.address, device: input.device, deviceSecret: input.deviceSecret, oldSecret: input.sessionSecret,
    })),
    session(input) {
      const secret = input.sessionSecret ?? '';
      const resolved = accounts.resolveSession(context, secret);
      if (!resolved) throw accounts.signInNeeded();
      return { ...accounts.sessionInfo(context, resolved), installed: resolved.kind === 'full' ? installedFor(input) : null, csrfToken: accounts.csrfTokenOf(secret) };
    },
    confirmPassword: async (input) => opened(await accounts.confirmPassword(watched(input), own(input), input.body.password, input.body.code)),
    signOut(input) { accounts.signOut(watched(input), own(input)); return new SessionAnswer(null, 0, {}); },
    inviteInfo: (input) => accounts.inviteInfo(context, input.body.secret),
    takeInvite: (input) => accounts.takeInvite(watched(input), caller(input), input.body.secret),
    acceptInvite: async (input) => opened(await accounts.acceptInvite(watched(input), { ...input.body, address: input.address, device: input.device })),
    async resetPassword(input) { await accounts.resetPassword(watched(input), { ...input.body, address: input.address }); mails.send(); },
    askNewPassword(input) {
      // The only refusal, and it is the same for every address. Everything else is decided after the answer.
      if (!accounts.newPasswordByMail(context)) throw new AppError('conflict', 'Nobody gets a new password by email here. Ask an admin for a link.');
      mails.ask({ email: input.body.email, address: input.address });
    },
    async changePassword(input) {
      const session = await accounts.changePassword(watched(input), own(input), input.body.password, input.body.removeAccess);
      mails.send();
      return opened(session);
    },
    startTotp: (input) => accounts.startTotp(context, own(input)),
    finishTotp(input) {
      const { recoveryCodes, session } = accounts.finishTotp(watched(input), own(input), input.body.code);
      return opened(session, { recoveryCodes });
    },
    removeTotp: (input) => accounts.removeTotp(watched(input), own(input)),
    chooseLanguage: (input) => { accounts.chooseLanguage(context, own(input), input.body.language); },
    listOwnSessions: (input) => ({ sessions: accounts.listOwnSessions(context, own(input)) }),
    endOwnSession: (input) => accounts.endOwnSession(watched(input), own(input), id(input, 'sessionId')),

    listUsers: (input) => ({ users: accounts.listUsers(context, caller(input)) }),
    inviteUser(input) { const link = accounts.inviteUser(watched(input), caller(input), input.body); if (input.body.byMail) mails.send(); return { ...link, joinLink: joinLink(link.secret) }; },
    sendInviteAgain(input) { const link = accounts.sendInviteAgain(watched(input), caller(input), id(input, 'inviteId')); mails.send(); return { ...link, joinLink: joinLink(link.secret) }; },
    listInvites: (input) => ({ ...accounts.listInvites(context, caller(input)), canJoin: joinLink('') !== null }),
    removeInvite: (input) => accounts.removeInvite(watched(input), caller(input), id(input, 'inviteId')),
    updateUser: (input) => accounts.updateUser(watched(input), caller(input), id(input, 'userId'), input.body),
    removeUser: (input) => accounts.removeUser(watched(input), caller(input), id(input, 'userId')),
    createResetLink(input) { const link = accounts.createResetLink(watched(input), caller(input), id(input, 'userId'), input.body.byMail); if (input.body.byMail) mails.send(); return link; },
    removeSecondFactor: (input) => accounts.removeSecondFactor(watched(input), caller(input), id(input, 'userId')),
    listSessions: (input) => ({ sessions: accounts.listSessions(context, caller(input), id(input, 'userId')) }),
    endSession: (input) => accounts.endSession(watched(input), caller(input), id(input, 'userId'), id(input, 'sessionId')),
    listGroups: (input) => ({ groups: accounts.listGroups(context, caller(input)) }),
    createGroup: (input) => accounts.createGroup(watched(input), caller(input), input.body.name),
    updateGroup: (input) => accounts.updateGroup(watched(input), caller(input), id(input, 'groupId'), input.body),
    removeGroup: (input) => accounts.removeGroup(watched(input), caller(input), id(input, 'groupId')),
    readSettings: (input) => accounts.readSettings(context, caller(input)),
    updateSettings: (input) => accounts.updateSettings(watched(input), caller(input), input.body),
    readAudit: (input) => accounts.readAudit(context, caller(input), input.query),

    listTokens: (input) => ({ tokens: accounts.listTokens(context, own(input)) }),
    createToken: (input) => accounts.createToken(watched(input), caller(input), input.body),
    updateToken: (input) => accounts.updateToken(watched(input), caller(input), id(input, 'tokenId'), input.body, input.signedIn?.confirmed === true),
    removeToken: (input) => accounts.removeToken(watched(input), own(input), id(input, 'tokenId')),
    startViewAs: (input) => accounts.startViewAs(watched(input), caller(input), id(input, 'baseId'), input.body.userId),
    stopViewAs: (input) => accounts.stopViewAs(context, own(input)),
  };

}

type Anyone = Pick<HandlerInput, 'actor' | 'signedIn' | 'address' | 'params'>;
const caller = ({ actor, address }: Anyone): Caller => ({ actor, address });
function own({ signedIn, address }: Anyone): Own {
  if (!signedIn) throw accounts.signInNeeded();
  return { userId: signedIn.actor.userId, sessionId: signedIn.actor.sessionId, address };
}
/** The pipeline has checked the kind of every ID in the path. */
function id<K extends IdKind>({ params }: Anyone, name: `${K}Id`): Id<K> {
  const value = params[name];
  if (value === undefined) throw new Error(`The path has no ${name}`);
  return value as Id<K>;
}
