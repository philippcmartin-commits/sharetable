import { newId } from '@sharetable/shared';
import type { AccountRouteName } from '@sharetable/shared';
import { OTHER_PASSWORD, PASSWORD } from '../accounts/world.ts';
import { hashSecret, newSecret } from '../../src/accounts/secrets.ts';
import { storeMailServer } from '../../src/data/mail/server.ts';
import { ADMIN } from '../app/client.ts';
import type { ActorName, Site, Things } from './cast.ts';
import { everyRoute, installation, open, own } from './matrix.ts';
import type { Case } from './matrix.ts';

const users = installation('users');
/** One more session of this person, or an ID that nobody has. */
function sessionOf({ db }: Site, userId: string | undefined): string {
  const id = newId('session');
  const row = db.prepare('SELECT * FROM sessions LIMIT 1').get();
  if (!userId || !row) return id;
  const copy = { ...row, id, user_id: userId, secret_hash: id };
  db.prepare(`INSERT INTO sessions (${Object.keys(copy).join(', ')}) VALUES (${Object.keys(copy).map(() => '?').join(', ')})`).run(...Object.values(copy) as string[]);
  return id;
}
/** One more invite, for the address of this person. */
function inviteFor({ db }: Site, userId: string | undefined): string {
  const secret = newSecret('invite');
  const row = db.prepare("SELECT * FROM account_links WHERE kind = 'invite' LIMIT 1").get();
  const email = userId && db.prepare('SELECT email FROM users WHERE id = ?').get(userId)?.['email'];
  if (!row || !email) return secret;
  const copy = { ...row, id: newId('invite'), email, secret_hash: hashSecret(secret), used_at: null };
  db.prepare(`INSERT INTO account_links (${Object.keys(copy).join(', ')}) VALUES (${Object.keys(copy).map(() => '?').join(', ')})`).run(...Object.values(copy) as string[]);
  return secret;
}
const inviteId = ({ db }: Site): unknown => db.prepare("SELECT id FROM account_links WHERE kind = 'invite'").get()?.['id'];
/** So that links can be mailed. Nothing is sent: these servers have no `Post`. */
const withMail = (site: Site): void => { storeMailServer(site.db, { host: '127.0.0.1', port: 9, encryption: 'none', user: null, passwordEncrypted: null, sender: { address: 'tables@example.com', name: '' }, allowText: false, appAddress: 'https://tables.example.com', since: '2026-12-01T00:00:00.000Z' }); };
const neutral = (t: Things): string => `/users/${t.people.neutral}`;

/** The routes in `accountRoutes`. */
const cases: Record<AccountRouteName, Case> = {
  setupState: { expected: open(), request: () => ['/setup'] },
  setup: { alone: true, expected: open(), through: 'notFound', request: () => ['/setup', { code: 'x'.repeat(30), ...ADMIN }] },
  signIn: { alone: true, expected: open(), request: () => ['/session', { email: 'neutral@example.com', password: PASSWORD }] },
  inviteInfo: { alone: true, expected: open(), request: (t) => ['/invites/look', { secret: t.inviteSecret }] },
  acceptInvite: { expected: open(), request: (t) => ['/invites/accept', { secret: t.inviteSecret, name: 'New', password: OTHER_PASSWORD }] },
  takeInvite: { alone: true, expected: own(), request: (t, actor, _send, site) => ['/invites/take', { secret: inviteFor(site, t.people[actor]) }] },
  resetPassword: { expected: open(), request: (t) => ['/password/reset', { secret: t.resetSecret, password: OTHER_PASSWORD }] },
  askNewPassword: { expected: open(), request: (_t, _actor, _send, site) => { withMail(site); return ['/password/forgotten', { email: 'neutral@example.com' }]; } },

  session: { expected: own({ reads: true }), request: () => ['/session'] },
  confirmPassword: { alone: true, expected: own(), request: () => ['/session/confirm', { password: PASSWORD }] },
  signOut: { alone: true, expected: { ...own(), viewingAs: 'yes' }, request: () => ['/session'] },
  changePassword: { alone: true, expected: own(), request: () => ['/me/password', { password: OTHER_PASSWORD }] },
  startTotp: { alone: true, expected: own(), request: () => ['/me/totp'] },
  finishTotp: { alone: true, expected: own(), through: 'invalidValue', request: async (_t, actor, send) => { await send(actor, 'POST', '/me/totp'); return ['/me/totp', { code: '000000' }]; } },
  removeTotp: { alone: true, expected: own(), request: () => ['/me/totp'] },
  chooseLanguage: { alone: true, expected: own(), request: () => ['/me/language', { language: 'de' }] },
  listOwnSessions: { expected: own({ reads: true }), request: () => ['/me/sessions'] },
  endOwnSession: { alone: true, expected: own(), request: (t, actor: ActorName, _send, site) => [`/me/sessions/${sessionOf(site, t.people[actor])}`] },

  listUsers: { expected: users, request: () => ['/users'] },
  inviteUser: { expected: users, request: () => ['/users/invites', { email: 'someone@example.com' }] },
  listInvites: { expected: users, request: () => ['/users/invites'] },
  sendInviteAgain: { expected: users, request: (_t, _actor, _send, site) => { withMail(site); return [`/users/invites/${inviteId(site)}/send`]; } },
  removeInvite: { expected: users, request: (_t, _actor, _send, site) => [`/users/invites/${inviteId(site)}`] },
  updateUser: { expected: users, request: (t) => [neutral(t), { name: 'Renamed' }] },
  removeUser: { expected: users, request: (t) => [neutral(t)] },
  createResetLink: { expected: users, request: (t) => [`${neutral(t)}/reset`] },
  removeSecondFactor: { expected: users, request: (t) => [`${neutral(t)}/totp`] },
  listSessions: { expected: users, request: (t) => [`${neutral(t)}/sessions`] },
  endSession: { expected: users, request: (t, _actor, _send, site) => [`${neutral(t)}/sessions/${sessionOf(site, t.people.neutral)}`] },
  listGroups: { expected: users, request: () => ['/groups'] },
  createGroup: { expected: users, request: () => ['/groups', { name: 'New' }] },
  updateGroup: { expected: users, request: (t) => [`/groups/${t.quiet}`, { name: 'Renamed' }] },
  removeGroup: { expected: users, request: (t) => [`/groups/${t.quiet}`] },
  readSettings: { expected: installation('settings'), request: () => ['/settings'] },
  updateSettings: { alone: true, expected: installation('settings'), request: () => ['/settings', { exportHours: 12 }] },
  readAudit: { expected: users, request: () => ['/audit'] },
};
everyRoute(cases);
