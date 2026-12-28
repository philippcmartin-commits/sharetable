import { AppError, THIS_COMPUTER } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { UserRow } from '../data/accounts/users.ts';
import { timeAt } from './context.ts';
import type { Accounts } from './context.ts';

/** How somebody gets in: with a password, or with the account of a provider (decision 027). */
type Ways = Pick<Accounts, 'data' | 'powers'>;

const KEY = 'signInWithProviders';
/** `address`: where people open this server, for the way back from a provider. null: nobody has entered it, so there is no such way. */
interface ProviderRules { address: string | null; /** Nobody signs in with a password, except whoever `keepsPassword`. */ passwordsOff: boolean }

export function providerRules({ data }: Pick<Accounts, 'data'>): ProviderRules {
  const stored = data.installation.settings().get(KEY) as Partial<ProviderRules> | undefined;
  return { address: typeof stored?.address === 'string' ? stored.address : null, passwordsOff: stored?.passwordsOff === true };
}
export const setProviderRules = ({ data }: Pick<Accounts, 'data'>, rules: ProviderRules): void => { data.installation.setSetting(KEY, rules); };

export const hasPassword = (user: UserRow): boolean => user.passwordHash !== '';
/** The door that stays open when a provider is down: Owners and whoever manages the settings. */
export const keepsPassword = (context: Ways, userId: Id<'user'>): boolean => { const { owner, settings } = context.powers(userId); return owner || settings; };
/** Whether a password may let this person in now. */
export const maySignInWithPassword = (context: Ways, userId: Id<'user'>): boolean => !providerRules(context).passwordsOff || keepsPassword(context, userId);
/** Whether the person has a password that lets them in. */
export const canUsePassword = (context: Ways, user: UserRow): boolean => hasPassword(user) && maySignInWithPassword(context, user.id);

/**
 * The address that links in mails begin with: only one that an admin has entered, never where a request came to. null: links can't be mailed (decision 028).
 * Without HTTPS the new password would travel in the clear.
 */
export function linkAddress({ data }: Pick<Accounts, 'data'>): string | null {
  const address = data.mails.server()?.appAddress ?? null;
  if (address === null) return null;
  const { protocol, hostname } = new URL(address);
  return protocol === 'https:' || THIS_COMPUTER.has(hostname.replace(/^\[|\]$/g, '')) ? address : null;
}
export function needLinkAddress(context: Pick<Accounts, 'data'>): void {
  if (linkAddress(context) === null) throw new AppError('conflict', 'Links can’t be sent by mail here. An admin has to enter a mail server and the address of the app.');
}
/** Whether the page to sign in helps whoever forgot their password. */
export const newPasswordByMail = (context: Pick<Accounts, 'data'>): boolean => linkAddress(context) !== null && !providerRules(context).passwordsOff;
/**
 * What somebody gets who forgot their password. `askAdmin`: their mailbox would be the key to other people's accounts and data. The same people whom a provider
 * never finds by their address (`../sso/whose.ts`).
 */
export function forgottenWay(context: Ways, user: UserRow): 'link' | 'provider' | 'askAdmin' {
  const { users, settings, owner, access } = context.powers(user.id);
  if (users || settings || owner || access) return 'askAdmin';
  return hasPassword(user) ? 'link' : 'provider';
}

/**
 * Somebody who had got into the account may have connected an account of their own with it. Those that an admin made possible, by an invite or a domain, stay.
 * If nothing else would let the person in any more, all of them stay.
 */
export function dropOwnTies(context: Ways, userId: Id<'user'>): void {
  const user = context.data.users.byId(userId);
  const { ties } = context.data.sso;
  if (user && (canUsePassword(context, user) || ties.ofUser(userId).some((tie) => tie.via !== 'self'))) ties.removeOwnMadeOf(userId);
}

/** So that nobody uses an account of somebody who doesn't notice. Needs a transaction. Without a mail server there is nothing to send. */
export function tellPasswordChanged(context: Pick<Accounts, 'data' | 'clock'>, userId: Id<'user'>): void {
  if (context.data.mails.server()) context.data.mails.queue({ kind: 'passwordChanged', userId }, timeAt(context.clock()));
}
