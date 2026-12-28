import { createHmac } from 'node:crypto';
import { AppError, SSO_RETURN, phrase } from '@sharetable/shared';
import type { Id, SsoLeaving, SsoOffer } from '@sharetable/shared';
import { MINUTE, missing, timeAt } from '../accounts/context.ts';
import type { Accounts, Own } from '../accounts/context.ts';
import { inviteOf } from '../accounts/invites.ts';
import { hashSecret, newSecret } from '../accounts/secrets.ts';
import { requireOwn } from '../accounts/sessions.ts';
import { newPasswordByMail, providerRules } from '../accounts/ways.ts';
import type { Proven, Start } from '../data/accounts/ssoStarts.ts';
import { isUsable, opened } from './context.ts';
import type { Sso } from './context.ts';
import { ProviderProblem } from './provider/problem.ts';

const VALID_FOR = 10 * MINUTE;
export const START_SECONDS = VALID_FOR / 1000;
/**
 * `state`, `nonce` and the secret of PKCE follow from the one secret that only this browser has, in its cookie. So the database has nothing with which
 * somebody could finish what another one began, and none of the three leads to the others.
 */
const madeOf = (browserSecret: string, what: 'state' | 'nonce' | 'verifier'): string => createHmac('sha256', browserSecret).update(`sso ${what}`).digest('base64url'); // no text

/** With what people can sign in here. Nothing as long as nobody has entered the address of this server. */
export function offer({ accounts }: Pick<Sso, 'accounts'>): SsoOffer {
  const { address, passwordsOff } = providerRules(accounts);
  return { address, passwordsOff, newPasswordByMail: newPasswordByMail(accounts), providers: address === null ? [] : accounts.data.sso.providers.list().filter(isUsable).map(({ id, name }) => ({ id, name })) };
}

/** `browserSecret` belongs into a cookie of its own. */
export interface Begun extends SsoLeaving { browserSecret: string }
interface From { providerId: Id<'provider'>; /** Where the page is that asks, from its header Origin. */ origin: string | undefined }
type What = Pick<Start, 'kind' | 'userId' | 'sessionId' | 'inviteId' | 'name'>;
const NOTHING = { userId: null, sessionId: null, inviteId: null, name: null };

export const startSignIn = (sso: Sso, from: From): Promise<Begun> => begin(sso, from, { ...NOTHING, kind: 'signIn' });
export const startInvite = (sso: Sso, from: From, { secret, name }: { secret: string; name: string }): Promise<Begun> =>
  begin(sso, from, { ...NOTHING, kind: 'invite', inviteId: inviteOf(sso.accounts, secret).id, name });
/** To connect an account with the own one, or to show once more who one is. Both only count for the session that asked. */
export function startOwn(sso: Sso, from: From, kind: 'tie' | 'confirm', own: Own): Promise<Begun> {
  requireOwn(sso.accounts, own);
  if (kind === 'confirm' && !sso.accounts.data.sso.ties.ofUser(own.userId).some((tie) => tie.providerId === from.providerId)) throw missing();
  return begin(sso, from, { ...NOTHING, kind, userId: own.userId, sessionId: own.sessionId });
}

async function begin({ accounts, client, onProblem }: Sso, { providerId, origin }: From, what: What): Promise<Begun> {
  const { providers, starts } = accounts.data.sso;
  const { address } = providerRules(accounts);
  const provider = providers.byId(providerId);
  if (!provider || !isUsable(provider) || address === null) throw missing();
  // The provider sends the browser to the entered address, and the cookie only comes along there.
  if (origin !== address) throw new AppError('conflict', phrase('Signing in with a provider only works at {address}. Open ShareTable there.', { address }));
  const browserSecret = newSecret('browser');
  const [state, nonce, verifier] = [madeOf(browserSecret, 'state'), madeOf(browserSecret, 'nonce'), madeOf(browserSecret, 'verifier')];
  let leaving: string;
  try {
    leaving = await client.leavingTo(opened(accounts, provider), { state, nonce, verifier, redirectUri: `${address}${SSO_RETURN}`, wantsName: what.kind === 'signIn' && provider.makesAccounts, again: what.kind === 'confirm' });
  } catch (error) {
    if (!(error instanceof ProviderProblem)) throw error;
    onProblem(provider.name, error.message);
    throw new AppError('conflict', phrase('{provider} can’t be reached now, or it is not set up rightly here. Try again later, or ask an admin.', { provider: provider.name }));
  }
  const now = accounts.clock();
  accounts.data.transaction(() => {
    // It may have been removed while we asked.
    if (providers.byId(providerId)?.revision !== provider.revision) throw missing();
    starts.removeOld(timeAt(now));
    starts.add({ ...what, stateHash: hashSecret(state), browserHash: hashSecret(browserSecret), providerId, providerRevision: provider.revision, startedAt: timeAt(now), expiresAt: timeAt(now, VALID_FOR) });
  });
  return { address: leaving, browserSecret };
}

interface CameBack { code?: string | undefined; state?: string | undefined; iss?: string | undefined; error?: string | undefined }
/**
 * The provider has sent the browser back. Asks it who that is, once, and keeps the answer for `finish`. Tells the browser nothing: the page that follows asks by itself.
 * Without the cookie of the browser that began nothing happens, so nobody can be signed in through a link that somebody else made.
 */
export async function comeBack({ accounts, client, onProblem }: Sso, browserSecret: string | undefined, { code, state, iss, error }: CameBack): Promise<void> {
  if (browserSecret === undefined || state === undefined) return;
  const { providers, starts } = accounts.data.sso;
  const start = starts.take(hashSecret(state), hashSecret(browserSecret), timeAt(accounts.clock()));
  if (!start) return;
  const settle = (proven: Proven | null, problem: string | null): void => { starts.settle(start.stateHash, { proven, problem }); };
  const provider = providers.byId(start.providerId);
  if (!provider || provider.revision !== start.providerRevision) { settle(null, 'changed'); return; }
  if (error !== undefined || code === undefined) { settle(null, 'refusedThere'); return; }
  try {
    settle(await client.whoIs(opened(accounts, provider), {
      code, iss: iss ?? null, nonce: madeOf(browserSecret, 'nonce'), verifier: madeOf(browserSecret, 'verifier'), redirectUri: `${providerRules(accounts).address ?? ''}${SSO_RETURN}`, startedAt: Date.parse(start.startedAt),
    }), null);
  } catch (problem) {
    settle(null, problem instanceof ProviderProblem ? problem.message : 'server');
    if (!(problem instanceof ProviderProblem)) throw problem;
    onProblem(provider.name, problem.message);
  }
}
/** What this browser began and came back with. null: nothing, or it is over. */
export function backWith({ data, clock }: Accounts, browserSecret: string | undefined): ReturnType<Accounts['data']['sso']['starts']['ofBrowser']> {
  const found = browserSecret === undefined ? null : data.sso.starts.ofBrowser(hashSecret(browserSecret), timeAt(clock()));
  return found && (found.proven || found.problem !== null) ? found : null;
}
