import { z } from 'zod';
import type { Id } from '../model/ids.ts';
import { nameSchema } from '../model/names.ts';
import type { CsrfToken } from './accounts.ts';

/* Signing in with the account of another provider (OpenID Connect, decision 027). */

/** Kept sign by sign as it was entered, because the provider has to call itself exactly the same. */
const issuer = z.string().trim().max(500).refine((text) => {
  const url = /^[\x21-\x7e]+$/.test(text) && URL.canParse(text) ? new URL(text) : null;
  return url !== null && url.protocol === 'https:' && url.username === '' && url.password === '' && !/[?#]/.test(text);
}, { message: 'Expected an address that begins with https://, like https://login.example.com' });
/** Whole domains. One below it is another one. */
const domain = z.string().trim().toLowerCase().max(253).regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/, { message: 'Expected a domain like example.com' });
/** Where people open this server. The cookie of a sign-in only goes over HTTPS, or on this computer. */
const ssoAddressSchema = z.string().trim().max(300).transform((value, ctx) => {
  const url = URL.canParse(value) ? new URL(value) : null;
  const isFine = url && (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost'));
  if (!isFine || url.username || url.password || url.search || url.hash || url.pathname !== '/') { ctx.addIssue({ code: 'custom', message: 'Expected an address like https://tables.example.com' }); return z.NEVER; }
  return url.origin;
});

export const ssoProviderSchema = z.strictObject({
  /** On the button: "Sign in with …". */ name: nameSchema(40), issuer, clientId: z.string().trim().min(1).max(300).regex(/^[\x21-\x7e]+$/, { message: 'Only letters, digits and signs without spaces' }),
  /** Left out: the stored one stays. Needed again with another issuer, client or network. */ secret: z.string().min(1).max(1000).regex(/^[\x20-\x7e]+$/, { message: 'Only letters, digits and signs' }).optional(),
  /** The provider runs in the own network. Opens exactly the name and port of the issuer. */ ownNetwork: z.boolean(),
  /** A confirmed address in one of `domains` finds the account that has it. Never one of somebody who manages users, settings or the access to something. */ byAddress: z.boolean(),
  domains: z.array(domain).max(50).transform((all) => [...new Set(all)]),
  /** Whoever has such an address and no account gets one, without any rights. */ makesAccounts: z.boolean(),
  /** The provider confirms every address, although it doesn't say so. */ confirmsAddresses: z.boolean(),
  /** Then ours isn't asked for. */ checksSecondFactor: z.boolean(),
}).refine((provider) => !provider.byAddress || provider.domains.length > 0, { message: 'Name at least one domain', path: ['domains'] })
  .refine((provider) => provider.byAddress || (!provider.makesAccounts && !provider.confirmsAddresses), { message: 'This only counts together with finding accounts by their address', path: ['byAddress'] });
export type SsoProviderInput = z.infer<typeof ssoProviderSchema>;

export const ssoRulesSchema = z.strictObject({ address: ssoAddressSchema, /** Only Owners and people with `settings.manage` can still sign in with a password. */ passwordsOff: z.boolean() });
export type SsoRules = z.infer<typeof ssoRulesSchema>;

/** Never has the secret. */
export interface SsoProviderView extends Omit<SsoProviderInput, 'secret'> {
  id: Id<'provider'>; /** It was lost with a restore, and nobody can sign in until it is entered again. */ needsSecret: boolean;
  /** Who can sign in with it now. */ people: number; /** Those of them who have no other way in. */ onlyWay: number;
}
export interface SsoSettingsAnswer {
  providers: SsoProviderView[]; /** null: nobody has entered it yet, and nobody can sign in this way. */ address: string | null; /** What this server believes its address is. */ suggestedAddress: string;
  passwordsOff: boolean;
  /** Who can always sign in with a password. */ keepPassword: { id: Id<'user'>; name: string; /** Without one they have no such door. */ hasPassword: boolean }[];
  /** Active people whose only way in is their password, and who don't keep it. */ onlyPassword: number;
}
/** For the page to sign in and the one of an invite. */
export interface SsoOffer {
  providers: { id: Id<'provider'>; name: string }[]; address: string | null; passwordsOff: boolean;
  /** Whoever forgot their password can ask for a mail (decision 028). */ newPasswordByMail: boolean;
}

/** How an account of a provider came to belong to somebody here. */
export type TieWay = 'self' | 'invite' | 'address';
export interface TieView { id: Id<'tie'>; provider: { id: Id<'provider'>; name: string }; email: string | null; via: TieWay; createdAt: string; lastUsedAt: string | null }
export interface TiesAnswer { ties: TieView[]; /** false: the account was made through a provider. */ hasPassword: boolean }

/** The browser goes to this address of the provider. */
export interface SsoLeaving { address: string }
/** What was done after coming back. With a new session there is a new CSRF token. */
export interface SsoFinished extends Partial<CsrfToken> { did: 'signIn' | 'invite' | 'tie' | 'confirm' }
