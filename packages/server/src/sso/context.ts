import type { Accounts } from '../accounts/context.ts';
import { decrypt, encrypt } from '../accounts/encryption.ts';
import type { StoredProvider } from '../data/accounts/ssoProviders.ts';
import { hostAndPort } from './provider/ask.ts';
import type { Provider, ProviderClient } from './provider/client.ts';

/** What every function here gets as its first argument. `accounts` is the one that tells the HTTP layer of its audit entry. */
export interface Sso { accounts: Accounts; client: ProviderClient; /** For the log of the server. Never has a code, a token or a secret. */ onProblem(provider: string, problem: string): void }

type Bound = Pick<StoredProvider, 'issuer' | 'clientId' | 'ownNetwork'>;
/** The client secret only opens for the provider it was entered for. Whoever changes the row in the database can't make us send it somewhere else. */
const purposeOf = ({ issuer, clientId, ownNetwork }: Bound): string => `sso:${JSON.stringify([issuer, clientId, ownNetwork])}`;
export const isSameProvider = (one: Bound, other: Bound): boolean => purposeOf(one) === purposeOf(other);
export const sealed = ({ encryptionKey }: Accounts, bound: Bound, secret: string): string => encrypt(encryptionKey, purposeOf(bound), secret);

export const providerWith = ({ issuer, clientId, ownNetwork }: Bound, secret: string): Provider => ({ issuer, clientId, secret, allowed: ownNetwork ? hostAndPort(new URL(issuer)) : null });
export const opened = ({ encryptionKey }: Accounts, stored: StoredProvider): Provider => providerWith(stored, decrypt(encryptionKey, purposeOf(stored), stored.secretEncrypted));
/** False after a restore without the key of the original: then the secret has to be entered again. */
export const isUsable = ({ secretEncrypted }: StoredProvider): boolean => secretEncrypted !== '';
