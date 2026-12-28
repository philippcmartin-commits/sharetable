import { newId } from '@sharetable/shared';
import type { Id, SsoRouteName } from '@sharetable/shared';
import type { ActorName, Site } from './cast.ts';
import { everyRoute, installation, open, own } from './matrix.ts';
import type { Case } from './matrix.ts';

/** Nothing answers there, so whoever gets through gets "conflict" or "invalidValue". What happens with a provider that answers is in `test/sso`. */
const input = { name: 'Company', issuer: 'https://127.0.0.1:1', clientId: 'sharetable', ownNetwork: true, byAddress: false, domains: [], makesAccounts: false, confirmsAddresses: false, checksSecondFactor: false };

/** A provider, and an account there for whoever asks. */
function connected({ db, as, t }: Site, actor: ActorName): { providerId: Id<'provider'>; tieId: Id<'tie'> } {
  const [providerId, tieId] = [newId('provider'), newId('tie')];
  db.exec('DELETE FROM sso_providers');
  db.prepare("INSERT INTO sso_providers VALUES (?, 'Company', 'https://127.0.0.1:1', 'sharetable', ?, 1, 0, '[]', 0, 0, 0, 1, 't')").run(providerId, 'v1.AAAA.AAAA.AAAA');
  const person = { readToken: t.people.owner, writeToken: t.people.owner, otherToken: t.people.boss, tableToken: t.people.owner, besideToken: t.people.owner, stranger: t.people.neutral }[actor as string] ?? t.people[actor];
  db.prepare("INSERT INTO sso_ties VALUES (?, ?, 'number-1', ?, NULL, 'self', 't', NULL)").run(tieId, providerId, person);
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('signInWithProviders', ?)").run(JSON.stringify({ address: as(actor).url, passwordsOff: false }));
  return { providerId, tieId };
}
const body = (site: Site, actor: ActorName) => ({ providerId: connected(site, actor).providerId });

// The stored secret can't be opened, which is as far as anybody can get here.
const cases: Record<SsoRouteName, Case> = {
  ssoOffer: { expected: open(), request: () => ['/sso'] },
  startSsoSignIn: { alone: true, expected: open(), through: 'serverError', request: (_t, actor, _send, site) => ['/sso/sign-in', body(site, actor)] },
  startSsoInvite: { alone: true, expected: open(), through: 'serverError', request: (t, actor, _send, site) => ['/invites/accept-with-provider', { secret: t.inviteSecret, name: 'New', ...body(site, actor) }] },
  // It leads to a page of the app, which this server doesn't have.
  returnFromSso: { expected: open(), through: 'notFound', request: () => ['/sso/return?code=abc&state=def'] },
  finishSso: { alone: true, expected: open(), through: 'notSignedIn', request: () => ['/sso/return', {}] },
  startSsoConfirm: { alone: true, expected: own(), through: 'serverError', request: (_t, actor, _send, site) => ['/session/confirm/provider', body(site, actor)] },
  listTies: { expected: own({ reads: true }), request: () => ['/me/ties'] },
  startSsoTie: { alone: true, expected: own(), through: 'serverError', request: (_t, actor, _send, site) => ['/me/ties', body(site, actor)] },
  removeTie: { expected: own(), request: (_t, actor, _send, site) => [`/me/ties/${connected(site, actor).tieId}`] },
  readSso: { expected: installation('settings'), request: () => ['/sso/providers'] },
  addSsoProvider: { alone: true, expected: installation('settings'), through: 'invalidValue', request: () => ['/sso/providers', { ...input, secret: 'something' }] },
  changeSsoProvider: { expected: installation('settings'), request: (_t, actor, _send, site) => [`/sso/providers/${connected(site, actor).providerId}`, { ...input, name: 'Other' }] },
  removeSsoProvider: { expected: installation('settings'), request: (_t, actor, _send, site) => [`/sso/providers/${connected(site, actor).providerId}`] },
  setSsoRules: { alone: true, expected: installation('settings'), request: () => ['/sso/rules', { address: 'https://tables.example.com', passwordsOff: false }] },
};
everyRoute(cases);
