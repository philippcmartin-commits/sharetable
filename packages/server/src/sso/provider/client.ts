import { createHash } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import type { AllowedHost } from '../../outgoing/destination.ts';
import { askProvider } from './ask.ts';
import type { AskOptions } from './ask.ts';
import { checkIdToken } from './idToken.ts';
import type { Claims } from './idToken.ts';
import { keyFor, readKeys } from './keys.ts';
import type { Algorithm, KeySet } from './keys.ts';
import { metadataAddress, readMetadata } from './metadata.ts';
import type { Metadata } from './metadata.ts';
import { ProviderProblem } from './problem.ts';

/** A provider as it is connected. */
export interface Provider { issuer: string; clientId: string; secret: string; /** In the own network, and allowed by an admin. */ allowed: AllowedHost | null }
/** What the browser is sent away with. */
export interface Leaving {
  state: string; nonce: string; verifier: string; redirectUri: string; /** Also the name, for somebody who gets an account by the address. */ wantsName: boolean;
  /** The person has to sign in there again, even if they are signed in. */ again: boolean;
}
/** What came back. `iss`: who says to have sent it. */
interface Returned { code: string; iss: string | null; nonce: string; verifier: string; redirectUri: string; startedAt: number }

/** `max_age` alone should be enough for the time to be in the token. Google only sends it to whoever asks like this. */
const WHEN = JSON.stringify({ id_token: { auth_time: { essential: true } } });

const HOUR = 3_600_000;
const MINUTE = 60_000;
/** After a failure nobody asks again for so long, or strangers could keep us asking a provider that is down. */
const FAILED_MS = 10_000;

interface Kept<T> { at: number; value: Promise<T>; /** Over after this time. */ until: number }

/** Speaks with the providers, and remembers what they say about themselves and their keys for an hour. Knows nothing of accounts. */
export class ProviderClient {
  readonly #options: AskOptions;
  readonly #now: () => number;
  readonly #metadata = new Map<string, Kept<Metadata>>();
  readonly #keys = new Map<string, Kept<KeySet>>();
  constructor(now: () => number, options: AskOptions = {}) { this.#now = now; this.#options = options; }

  /** Whether everything is there that signing in needs. For an admin who has just entered it, so nothing remembered counts. */
  async tryOut(provider: Provider): Promise<void> {
    this.forget();
    await this.#keySet(provider, await this.#about(provider));
  }
  forget(): void { this.#metadata.clear(); this.#keys.clear(); }

  /** The address at the provider to which the browser goes. */
  async leavingTo(provider: Provider, { state, nonce, verifier, redirectUri, wantsName, again }: Leaving): Promise<string> {
    const url = new URL((await this.#about(provider)).authorizationEndpoint);
    const wanted = {
      response_type: 'code', client_id: provider.clientId, redirect_uri: redirectUri, scope: ['openid', 'email', ...(wantsName ? ['profile'] : [])].join(' '), state, nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...(again ? { prompt: 'login', max_age: '0', claims: WHEN } : {}),
    };
    for (const [name, value] of Object.entries(wanted)) url.searchParams.set(name, value);
    return url.href;
  }

  /** Gives the code back for a token, directly at the provider, and checks it. The token is dropped here, and so is the one for the API of the provider. */
  async whoIs(provider: Provider, { code, iss, nonce, verifier, redirectUri, startedAt }: Returned): Promise<Claims> {
    const about = await this.#about(provider);
    // The answer of another provider, handed on to this one (RFC 9207).
    if (iss === null ? about.namesItself : iss !== provider.issuer) throw new ProviderProblem('issuer');
    const { clientId, secret, allowed } = provider;
    const fields = { grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier };
    const form = about.secretIn === 'header'
      ? { fields, headers: { authorization: `Basic ${Buffer.from(`${formCoded(clientId)}:${formCoded(secret)}`).toString('base64')}` } } // no text
      : { fields: { ...fields, client_id: clientId, client_secret: secret } };
    const { status, value } = await askProvider(about.tokenEndpoint, { allowed, form }, this.#options);
    if (status !== 200) throw new ProviderProblem('code');
    return checkIdToken(value['id_token'], { issuer: provider.issuer, clientId, nonce, startedAt, now: this.#now() }, (algorithm, kid) => this.#keyOf(provider, about, algorithm, kid));
  }

  /** A key that isn't known may be new. So the provider is asked again, but not more than once a minute: whoever makes up names of keys must not decide how often we ask. */
  async #keyOf(provider: Provider, about: Metadata, algorithm: Algorithm, kid: string | null): Promise<KeyObject | null> {
    const found = keyFor(await this.#keySet(provider, about), algorithm, kid);
    const kept = this.#keys.get(cacheKey(provider));
    if (found || !kept || this.#now() - kept.at < MINUTE) return found;
    this.#keys.delete(cacheKey(provider));
    return keyFor(await this.#keySet(provider, about), algorithm, kid);
  }

  #about(provider: Provider): Promise<Metadata> {
    return this.#kept(this.#metadata, provider, async () => {
      const { status, value } = await askProvider(metadataAddress(provider.issuer), provider, this.#options);
      return readMetadata(provider.issuer, status, value);
    });
  }
  #keySet(provider: Provider, { keysAddress }: Metadata): Promise<KeySet> {
    return this.#kept(this.#keys, provider, async () => {
      const { status, value } = await askProvider(keysAddress, provider, this.#options);
      return readKeys(status, value);
    });
  }
  /** Whoever comes while the answer is on its way waits for the same one. */
  #kept<T>(all: Map<string, Kept<T>>, provider: Provider, ask: () => Promise<T>): Promise<T> {
    const [key, now] = [cacheKey(provider), this.#now()];
    const known = all.get(key);
    // A time to come means that the clock of the PC was changed.
    if (known && now >= known.at && now < known.until) return known.value;
    const made: Kept<T> = { at: now, value: ask(), until: now + HOUR };
    made.value.catch(() => { made.until = this.#now() + FAILED_MS; });
    all.set(key, made);
    return made.value;
  }
}
const cacheKey = ({ issuer, allowed }: Provider): string => JSON.stringify([issuer, allowed]);
/** As in a form, which is what the standard asks for here (RFC 6749, 2.3.1). */
const formCoded = (text: string): string => new URLSearchParams({ a: text }).toString().slice(2);
