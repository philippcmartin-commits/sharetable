import type { Accounts } from '../accounts/context.ts';
import { normalEmail } from '../accounts/signIn.ts';
import type { StoredProvider } from '../data/accounts/ssoProviders.ts';
import type { Proven } from '../data/accounts/ssoStarts.ts';
import type { Tie } from '../data/accounts/ssoTies.ts';
import type { UserRow } from '../data/accounts/users.ts';

/** `refused`: why, only for the audit log. Whoever signs in gets the same text for all of them. */
type Whose = { user: UserRow; /** null: found by the address, and to be connected now. */ tie: Tie | null } | { newEmail: string } | { refused: string };

/** Whose account it is (decision 027). Changes nothing. */
export function whose({ data, powers }: Accounts, provider: StoredProvider, proven: Proven): Whose {
  const { users, sso: { ties } } = data;
  const tie = ties.find(provider.id, proven.subject);
  if (tie) {
    const user = users.byId(tie.userId);
    return user?.status === 'active' ? { user, tie } : { refused: user?.status ?? 'removed' };
  }
  if (!provider.byAddress) return { refused: 'notConnected' };
  const email = proven.emailVerified || provider.confirmsAddresses ? plainAddress(proven.email) : null;
  if (email === null) return { refused: 'addressNotConfirmed' };
  if (!provider.domains.includes(email.slice(email.lastIndexOf('@') + 1))) return { refused: 'otherDomain' };
  const user = users.byEmail(email);
  if (!user) {
    if (!provider.makesAccounts) return { refused: 'notConnected' };
    // Otherwise whoever was removed would be back at once.
    return users.wasRemoved(email) ? { refused: 'removed' } : { newEmail: email };
  }
  if (user.status !== 'active') return { refused: user.status };
  const { users: people, settings, owner, access } = powers(user.id);
  if (people || settings || owner || access) return { refused: 'hasToConnect' };
  // The provider has given the address to somebody else.
  return ties.ofUser(user.id).some((one) => one.providerId === provider.id) ? { refused: 'addressOfAnother' } : { user, tie: null };
}

/** Only ASCII: "K" with the sign for Kelvin would become an ordinary "k", and so the address of somebody else. */
const plainAddress = (email: string | null): string | null => (email !== null && email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9.-]+$/i.test(email) ? normalEmail(email) : null);
