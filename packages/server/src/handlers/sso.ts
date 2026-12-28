import type { Id, SsoFinished, SsoRouteName } from '@sharetable/shared';
import type { Accounts, Own } from '../accounts/index.ts';
import { signInNeeded } from '../accounts/index.ts';
import { LeavingAnswer, PageAnswer, SessionAnswer } from '../http/answers.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import type { Sso } from '../sso/context.ts';
import { finish } from '../sso/finish.ts';
import type { AskOptions } from '../sso/provider/ask.ts';
import { ProviderClient } from '../sso/provider/client.ts';
import { addProvider, changeProvider, readSso, removeProvider, setRules } from '../sso/providers.ts';
import { START_SECONDS, comeBack, offer, startInvite, startOwn, startSignIn } from '../sso/starts.ts';
import type { Begun } from '../sso/starts.ts';
import { listTies, removeTie } from '../sso/ties.ts';
import { watchedAccounts } from './watched.ts';

interface Context { accounts: Accounts; clock: () => number; /** Where the server believes it is reached. */ address(): string; ask: AskOptions; onProblem: Sso['onProblem'] }
/** Strangers can start as often as they like, and must not fill the log with a provider that is down. */
const SAID_AGAIN_MS = 60_000;
type Anyone = Pick<HandlerInput, 'actor' | 'signedIn' | 'address'>;

/** Signing in with the account of another provider. */
export function ssoHandlers({ accounts, clock, address, ask, onProblem }: Context): Pick<Handlers, SsoRouteName> {
  const client = new ProviderClient(clock, ask);
  const said = new Map<string, number>();
  const sso: Sso = {
    accounts, client, onProblem: (provider, problem) => {
      const [key, now] = [`${provider}: ${problem}`, clock()];
      if (Math.abs(now - (said.get(key) ?? 0)) < SAID_AGAIN_MS) return;
      said.set(key, now);
      onProblem(provider, problem);
    },
  };
  const watched = (input: Pick<HandlerInput, 'auditItself' | 'auditWritten'>): Sso => ({ ...sso, accounts: watchedAccounts(accounts, input) });
  const caller = (input: Anyone) => ({ actor: input.actor, address: input.address });
  const own = ({ signedIn, address: from }: Anyone): Own => {
    if (!signedIn) throw signInNeeded();
    return { userId: signedIn.actor.userId, sessionId: signedIn.actor.sessionId, address: from };
  };
  const leaving = ({ browserSecret, address: to }: Begun) => new LeavingAnswer(browserSecret, START_SECONDS, { address: to });
  const from = ({ body, origin }: { body: { providerId: Id<'provider'> }; origin: string | undefined }) => ({ providerId: body.providerId, origin });
  return {
    ssoOffer: () => offer(sso),
    startSsoSignIn: async (input) => leaving(await startSignIn(sso, from(input))),
    startSsoInvite: async (input) => leaving(await startInvite(sso, from(input), input.body)),
    async returnFromSso(input) {
      // Whatever happened, a page follows. It asks what came of it, and nothing of the address stays in the history.
      await comeBack(sso, input.leavingSecret, input.query);
      return new PageAnswer('/sso');
    },
    finishSso(input) {
      const { did, session } = finish(watched(input), { browserSecret: input.leavingSecret, sessionSecret: input.sessionSecret, code: input.body.code, address: input.address, device: input.device });
      if (!session) return { did };
      const body: SsoFinished = { did, csrfToken: session.csrfToken };
      return new SessionAnswer(session.secret, Math.max(0, Math.floor((Date.parse(session.expiresAt) - clock()) / 1000)), body);
    },
    startSsoConfirm: async (input) => leaving(await startOwn(sso, from(input), 'confirm', own(input))),
    listTies: (input) => listTies(sso, own(input)),
    startSsoTie: async (input) => leaving(await startOwn(sso, from(input), 'tie', own(input))),
    removeTie: (input) => { removeTie(watched(input), own(input), input.params['tieId'] as Id<'tie'>); },

    readSso: (input) => readSso(sso, caller(input), address()),
    addSsoProvider: (input) => addProvider(watched(input), caller(input), input.body),
    changeSsoProvider: (input) => changeProvider(watched(input), caller(input), input.params['providerId'] as Id<'provider'>, input.body),
    removeSsoProvider: (input) => { removeProvider(watched(input), caller(input), input.params['providerId'] as Id<'provider'>); },
    setSsoRules: (input) => { setRules(watched(input), caller(input), input.body); },
  };
}
