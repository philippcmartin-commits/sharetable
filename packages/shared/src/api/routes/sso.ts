import { z } from 'zod';
import { idSchema } from '../../model/ids.ts';
import { nameSchema } from '../../model/names.ts';
import type { Route } from '../routeTypes.ts';
import { ssoProviderSchema, ssoRulesSchema } from '../sso.ts';

const manageSettings = { kind: 'permission', permissions: ['settings.manage'], scope: 'installation' } as const;
const manageBoth = { ...manageSettings, also: 'users.manage too for finding or making accounts by an address; nobody who is needed loses the only way in' } as const;
const own = { kind: 'signedIn', why: 'own account' } as const;
const providerId = idSchema('provider');
/** What a provider sends along. More than we know is no mistake, and what makes no sense counts as missing: a browser that comes from there gets a page and no error in JSON. */
const sent = (max: number) => z.string().min(1).max(max).optional().catch(undefined);

export const ssoRoutes = {
  ssoOffer: { method: 'GET', path: '/api/v1/sso', summary: 'With which providers people can sign in here', guard: { kind: 'public' } },
  startSsoSignIn: { method: 'POST', path: '/api/v1/sso/sign-in', summary: 'Begin to sign in with a provider', guard: { kind: 'public' }, body: z.strictObject({ providerId }) },
  startSsoInvite: {
    method: 'POST', path: '/api/v1/invites/accept-with-provider', summary: 'Begin to accept an invite with the account of a provider', guard: { kind: 'public' },
    body: z.strictObject({ secret: z.string().min(20).max(200), name: nameSchema(120), providerId }),
  },
  returnFromSso: {
    method: 'GET', path: '/api/v1/sso/return', summary: 'Where the provider sends the browser back to. Always leads to a page of the app', guard: { kind: 'public' },
    query: z.object({ code: sent(4000), state: sent(200), iss: sent(500), error: sent(200) }),
  },
  finishSso: { method: 'POST', path: '/api/v1/sso/return', summary: 'Do what was begun, after coming back', guard: { kind: 'public' }, audit: 'signIn', body: z.strictObject({ code: z.string().trim().min(6).max(40).optional() }) },

  startSsoConfirm: { method: 'POST', path: '/api/v1/session/confirm/provider', summary: 'Sign in at the provider again before a sensitive change', guard: own, body: z.strictObject({ providerId }) },
  listTies: { method: 'GET', path: '/api/v1/me/ties', summary: 'Accounts of providers that open the own account', guard: own },
  startSsoTie: { method: 'POST', path: '/api/v1/me/ties', summary: 'Begin to connect the account of a provider with the own one', guard: own, confirm: true, body: z.strictObject({ providerId }) },
  removeTie: { method: 'DELETE', path: '/api/v1/me/ties/:tieId', summary: 'Disconnect it; refused if it is the only way in', guard: own, confirm: true, audit: 'removeTie' },

  readSso: { method: 'GET', path: '/api/v1/sso/providers', summary: 'Connected providers and the rules for signing in', guard: manageSettings },
  addSsoProvider: { method: 'POST', path: '/api/v1/sso/providers', summary: 'Connect a provider; it is asked who it is', guard: manageBoth, confirm: true, audit: 'addSsoProvider', body: ssoProviderSchema },
  changeSsoProvider: {
    method: 'PUT', path: '/api/v1/sso/providers/:providerId', summary: 'Change it; with another issuer nobody is connected with it any more',
    guard: manageBoth, confirm: true, audit: 'changeSsoProvider', body: ssoProviderSchema,
  },
  removeSsoProvider: { method: 'DELETE', path: '/api/v1/sso/providers/:providerId', summary: 'Remove it, with everybody’s connection to it', guard: manageBoth, confirm: true, audit: 'removeSsoProvider' },
  setSsoRules: { method: 'PUT', path: '/api/v1/sso/rules', summary: 'The address of this server, and whether people can still sign in with a password', guard: manageBoth, confirm: true, audit: 'setSsoRules', body: ssoRulesSchema },
} satisfies Record<string, Route>;
