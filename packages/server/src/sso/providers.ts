import { AppError, SSO_MOST_PROVIDERS, newId, phrase } from '@sharetable/shared';
import type { Id, Said, SsoProviderInput, SsoRules, SsoSettingsAnswer } from '@sharetable/shared';
import { recorded, writeAudit } from '../accounts/audit.ts';
import { callerId, missing } from '../accounts/context.ts';
import type { Accounts, Caller, UserActor } from '../accounts/context.ts';
import { requirePermission } from '../accounts/permissions.ts';
import { canUsePassword, hasPassword, keepsPassword, providerRules, setProviderRules } from '../accounts/ways.ts';
import type { StoredProvider } from '../data/accounts/ssoProviders.ts';
import type { UserRow } from '../data/accounts/users.ts';
import { isSameProvider, isUsable, providerWith, sealed } from './context.ts';
import type { Sso } from './context.ts';
import { ProviderProblem } from './provider/problem.ts';

const activeUsers = ({ data }: Accounts): UserRow[] => data.users.list().filter((user) => user.status === 'active');
/** Active people who get in through this provider and in no other way. */
const onlyThrough = (accounts: Accounts, providerId: Id<'provider'>): UserRow[] => activeUsers(accounts).filter((user) => {
  const ties = accounts.data.sso.ties.ofUser(user.id);
  return ties.length > 0 && ties.every((tie) => tie.providerId === providerId) && !canUsePassword(accounts, user);
});

/** `suggested`: what the server believes its address is. */
export function readSso({ accounts }: Pick<Sso, 'accounts'>, caller: Caller, suggested: string): SsoSettingsAnswer {
  requirePermission(accounts, caller, 'settings.manage');
  const { providers, ties } = accounts.data.sso;
  const people = activeUsers(accounts);
  const keepers = people.filter((user) => keepsPassword(accounts, user.id));
  return {
    ...providerRules(accounts), suggestedAddress: suggested,
    providers: providers.list().map(({ secretEncrypted, revision: _, ...shown }) => ({ ...shown, needsSecret: secretEncrypted === '', people: ties.peopleAt(shown.id), onlyWay: onlyThrough(accounts, shown.id).length })),
    keepPassword: keepers.map((user) => ({ id: user.id, name: user.name, hasPassword: hasPassword(user) })),
    onlyPassword: people.filter((user) => !keepers.includes(user) && ties.ofUser(user.id).length === 0).length,
  };
}

const PROBLEMS: Record<ProviderProblem['reason'], Said> = {
  address: phrase('This address can’t be reached from here. All addresses of the provider have to begin with https://, and a server in your own network has to be allowed below.'),
  unreachable: phrase('The provider doesn’t answer. Check the address.'),
  certificate: phrase('The certificate of the provider isn’t valid.'), tooLarge: phrase('There is no provider at this address.'), answer: phrase('There is no provider at this address.'),
  issuer: phrase('The provider calls itself differently. Enter its issuer sign by sign as it stands there, also a slash at the end.'), method: phrase('This provider doesn’t take a client secret, so it can’t be used here.'),
  code: phrase('There is no provider at this address.'), token: phrase('There is no provider at this address.'),
};
/** Asks the provider who it is, before anything is stored. The secret isn't tried: only signing in shows whether it is right. */
async function tryOut({ accounts, client }: Sso, caller: Caller, action: string, input: SsoProviderInput, secret: string): Promise<void> {
  try { await client.tryOut(providerWith(input, secret)); } catch (error) {
    if (!(error instanceof ProviderProblem)) throw error;
    writeAudit(accounts, { userId: callerId(caller), action, address: caller.address, details: { result: 'failed', issuer: input.issuer, reason: error.message } });
    throw new AppError('invalidValue', PROBLEMS[error.reason], { path: ['issuer'] });
  }
}

/** What decides which accounts somebody can open with an address. Whoever widens it decides about people, so it needs both permissions. */
const reach = ({ issuer, clientId, ownNetwork, domains, makesAccounts, confirmsAddresses }: SsoProviderInput | StoredProvider): string => JSON.stringify([issuer, clientId, ownNetwork, [...domains].sort(), makesAccounts, confirmsAddresses]);
function requireRights(accounts: Accounts, caller: Caller, input: SsoProviderInput, before: StoredProvider | null): UserActor {
  const actor = requirePermission(accounts, caller, 'settings.manage');
  if (input.byAddress && !(before?.byAddress && reach(before) === reach(input))) requirePermission(accounts, caller, 'users.manage');
  // It switches off our own second factor, for Owners too.
  if (input.checksSecondFactor && !(before?.checksSecondFactor && before.issuer === input.issuer)) requirePermission(accounts, caller, 'users.manage');
  return actor;
}
const about = ({ name, issuer, clientId, ownNetwork, byAddress, domains, makesAccounts, confirmsAddresses, checksSecondFactor }: SsoProviderInput): Record<string, unknown> =>
  ({ name, issuer, clientId, ownNetwork, byAddress, domains, makesAccounts, confirmsAddresses, checksSecondFactor });
const secretNeeded = (): AppError => new AppError('invalidValue', 'Enter the client secret', { path: ['secret'] });
function requireFree(accounts: Accounts, { issuer }: SsoProviderInput, own: Id<'provider'> | null): void {
  if (accounts.data.sso.providers.list().some((other) => other.issuer === issuer && other.id !== own)) throw new AppError('conflict', 'This provider is connected already.', { path: ['issuer'] });
}

export async function addProvider(sso: Sso, caller: Caller, { secret, ...input }: SsoProviderInput): Promise<{ id: Id<'provider'> }> {
  const { accounts } = sso;
  requireRights(accounts, caller, input, null);
  if (secret === undefined) throw secretNeeded();
  await tryOut(sso, caller, 'addSsoProvider', input, secret);
  return recorded(accounts, { userId: callerId(caller), action: 'addSsoProvider', address: caller.address }, (note, target) => {
    requireRights(accounts, caller, input, null);
    const { providers } = accounts.data.sso;
    requireFree(accounts, input, null);
    if (providers.list().length >= SSO_MOST_PROVIDERS) throw new AppError('conflict', phrase('There can be {most} providers at most.', { most: SSO_MOST_PROVIDERS }));
    const id = newId('provider');
    providers.save({ ...input, id, secretEncrypted: sealed(accounts, input, secret), revision: 1 }, accounts.clock().toISOString());
    target(id);
    note(about(input));
    return { id };
  });
}

/** With another issuer the numbers of its people mean others, so nobody is connected any more. */
export async function changeProvider(sso: Sso, caller: Caller, id: Id<'provider'>, { secret, ...input }: SsoProviderInput): Promise<void> {
  const { accounts } = sso;
  const { providers, ties } = accounts.data.sso;
  const known = providers.byId(id);
  requireRights(accounts, caller, input, known);
  if (!known) throw missing();
  if (secret === undefined && (!isUsable(known) || !isSameProvider(known, input))) throw secretNeeded();
  if (!isSameProvider(known, input)) await tryOut(sso, caller, 'changeSsoProvider', input, secret ?? '');
  recorded(accounts, { userId: callerId(caller), action: 'changeSsoProvider', targetId: id, address: caller.address }, (note) => {
    const before = providers.byId(id);
    const actor = requireRights(accounts, caller, input, before);
    if (!before) throw missing();
    requireFree(accounts, input, id);
    // Meanwhile somebody else may have changed what the stored secret belongs to.
    if (secret === undefined && (!isUsable(before) || !isSameProvider(before, input))) throw secretNeeded();
    if (before.issuer !== input.issuer) {
      requireOtherWay(accounts, id);
      ties.removeAt(id);
      accounts.data.sessions.removeOfProvider(id, actor.sessionId);
    }
    providers.save({ ...input, id, secretEncrypted: secret === undefined ? before.secretEncrypted : sealed(accounts, input, secret), revision: before.revision + 1 }, accounts.clock().toISOString());
    note({ before: about(before), now: about(input), newSignIn: secret !== undefined });
  });
  sso.client.forget();
}

export function removeProvider({ accounts }: Pick<Sso, 'accounts'>, caller: Caller, id: Id<'provider'>): void {
  recorded(accounts, { userId: callerId(caller), action: 'removeSsoProvider', targetId: id, address: caller.address }, (note) => {
    const actor = requirePermission(accounts, caller, 'settings.manage');
    const { providers } = accounts.data.sso;
    const provider = providers.byId(id);
    if (!provider) throw missing();
    if (providerRules(accounts).passwordsOff && providers.list().filter(isUsable).every((other) => other.id === id)) throw new AppError('conflict', 'Let people sign in with a password again first. Without a provider nobody else could.');
    requireOtherWay(accounts, id);
    note({ name: provider.name, issuer: provider.issuer, people: accounts.data.sso.ties.peopleAt(id) });
    providers.remove(id);
    accounts.data.sessions.removeOfProvider(id, actor.sessionId);
  });
}
/** Whoever is needed here must not be shut out by it: nobody else could let them in again. */
function requireOtherWay(accounts: Accounts, id: Id<'provider'>): void {
  const isNeeded = ({ id: userId }: UserRow): boolean => { const { users, settings, owner } = accounts.powers(userId); return users || settings || owner; };
  if (onlyThrough(accounts, id).some(isNeeded)) throw new AppError('conflict', 'Somebody who manages people or settings, or owns something, has no other way in. They need a password or another provider first.');
}

export function setRules({ accounts }: Pick<Sso, 'accounts'>, caller: Caller, { address, passwordsOff }: SsoRules): void {
  recorded(accounts, { userId: callerId(caller), action: 'setSsoRules', address: caller.address }, (note) => {
    requirePermission(accounts, caller, 'settings.manage');
    const before = providerRules(accounts);
    if (passwordsOff && !before.passwordsOff) requireDoors(accounts);
    setProviderRules(accounts, { address, passwordsOff });
    // As a list, because a name like "passwordsOff" is no secret but looks like one.
    note({ changes: [{ setting: 'address', from: before.address, to: address }, { setting: 'nobodySignsInWithPassword', from: before.passwordsOff, to: passwordsOff }].filter(({ from, to }) => from !== to) });
  });
}
function requireDoors(accounts: Accounts): void {
  const { providers, ties } = accounts.data.sso;
  if (!providers.list().some(isUsable)) throw new AppError('conflict', 'Connect a provider first. Without one nobody could sign in.');
  const people = activeUsers(accounts);
  if (!people.some((user) => hasPassword(user) && accounts.powers(user.id).settings)) throw new AppError('conflict', 'Somebody who manages the settings needs a password, for the day when the provider doesn’t work.');
  if (people.some((user) => accounts.powers(user.id).users && !keepsPassword(accounts, user.id) && ties.ofUser(user.id).length === 0)) {
    throw new AppError('conflict', 'Somebody who manages people is not connected with a provider yet, and would have no way in any more.');
  }
}
