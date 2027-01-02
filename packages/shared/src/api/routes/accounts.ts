import { z } from 'zod';
import { idSchema } from '../../model/ids.ts';
import { nameSchema } from '../../model/names.ts';
import { revisionSchema } from '../../model/revision.ts';
import { settingsSchema } from '../settings.ts';
import { LANGUAGES } from '../../language/languages.ts';
import type { Language } from '../../language/languages.ts';
import type { Route } from '../routeTypes.ts';

const email = z.email().max(254).transform((value) => value.toLowerCase());
const PASSWORD_MIN = 12;
/** The server also refuses passwords on its local list of common ones. */
const newPassword = z.string().min(PASSWORD_MIN).max(200);
const password = z.string().min(1).max(200);
const name = nameSchema(120);
const code = z.string().trim().min(6).max(40);
const secret = z.string().min(20).max(200);
/** Also to the address of the account or invite. Refused if links can't be mailed here. */
const byMail = z.boolean().default(false);
const members = z.array(idSchema('user')).max(5000);

const manage = { kind: 'permission', permissions: ['users.manage'], scope: 'installation' } as const;
/** Every route here that changes someone's rights or account also passes AccessService.exceeds. */
const manageWithin = { ...manage, also: 'nobody affected may have or get a right the user does not have' } as const;
/** Suspending and ending sessions is always possible, so a stolen account can be stopped by any user manager. */
const manageStop = { ...manage, also: 'not the last Owner or user manager; leaving a group must not lift a restriction; adding, restoring or removing needs the rights of the person' } as const;
const manageSettings = { kind: 'permission', permissions: ['settings.manage'], scope: 'installation' } as const;
const own = (why: string) => ({ kind: 'signedIn', why }) as const;

export const accountRoutes = {
  setupState: { method: 'GET', path: '/api/v1/setup', summary: 'Says whether the first admin exists', guard: { kind: 'public' } },
  setup: { method: 'POST', path: '/api/v1/setup', summary: 'Create the first admin with the one-time code', guard: { kind: 'public' }, audit: 'setup', body: z.strictObject({ code: secret, email, name, password: newPassword }) },
  signIn: { method: 'POST', path: '/api/v1/session', summary: 'Sign in', guard: { kind: 'public' }, audit: 'signIn', body: z.strictObject({ email, password, code: code.optional() }) },
  session: { method: 'GET', path: '/api/v1/session', summary: 'Who is signed in', guard: own('own session') },
  confirmPassword: { method: 'POST', path: '/api/v1/session/confirm', summary: 'Enter the password again before a sensitive change', guard: own('own session'), body: z.strictObject({ password, code: code.optional() }) },
  signOut: { method: 'DELETE', path: '/api/v1/session', summary: 'Sign out', guard: own('own session'), audit: 'signOut' },
  inviteInfo: { method: 'POST', path: '/api/v1/invites/look', summary: 'Show the email address of an invite', guard: { kind: 'public' }, body: z.strictObject({ secret }) },
  acceptInvite: { method: 'POST', path: '/api/v1/invites/accept', summary: 'Create the account of an invite', guard: { kind: 'public' }, audit: 'acceptInvite', body: z.strictObject({ secret, name, password: newPassword }) },
  takeInvite: { method: 'POST', path: '/api/v1/invites/take', summary: 'Take an invite with an account that has its address already', guard: own('own address'), audit: 'takeInvite', body: z.strictObject({ secret }) },
  resetPassword: { method: 'POST', path: '/api/v1/password/reset', summary: 'Set a new password with a reset link', guard: { kind: 'public' }, audit: 'resetPassword', body: z.strictObject({ secret, password: newPassword }) },
  askNewPassword: { method: 'POST', path: '/api/v1/password/forgotten', summary: 'Ask for a mail with a link for a new password; the answer is the same for every address', guard: { kind: 'public' }, body: z.strictObject({ email }) },
  changePassword: {
    method: 'PUT', path: '/api/v1/me/password', summary: 'Change the own password; the session gets a new cookie and CSRF token', guard: own('own account'), confirm: true, audit: 'changePassword',
    body: z.strictObject({
      password: newPassword,
      /** Also removes everything that lets someone in through this account: API tokens, known browsers, invites and reset links the person made. Otherwise they stay, so scripts go on working. */
      removeAccess: z.boolean().default(false),
    }),
  },
  startTotp: { method: 'POST', path: '/api/v1/me/totp', summary: 'Start setting up an authenticator app', guard: own('own account'), confirm: true },
  finishTotp: { method: 'PUT', path: '/api/v1/me/totp', summary: 'Confirm it and get recovery codes', guard: own('own account'), confirm: true, audit: 'totpOn', body: z.strictObject({ code }) },
  removeTotp: { method: 'DELETE', path: '/api/v1/me/totp', summary: 'Remove it; refused while it is required for everyone', guard: own('own account'), confirm: true, audit: 'totpOff' },

  chooseLanguage: {
    method: 'PUT', path: '/api/v1/me/language', summary: 'Choose the language of the app and of emails; null: as the browser', guard: own('own account'),
    body: z.strictObject({ language: z.enum(Object.keys(LANGUAGES) as [Language, ...Language[]]).nullable() }),
  },
  listOwnSessions: { method: 'GET', path: '/api/v1/me/sessions', summary: 'Where the own account is signed in', guard: own('own account') },
  endOwnSession: { method: 'DELETE', path: '/api/v1/me/sessions/:sessionId', summary: 'Sign out on another device', guard: own('own account'), audit: 'endSession' },

  listUsers: { method: 'GET', path: '/api/v1/users', summary: 'All users', guard: manage },
  inviteUser: {
    method: 'POST', path: '/api/v1/users/invites', summary: 'Create an invite link, and send it; with a name the account is there at once',
    guard: manageWithin, confirm: true, audit: 'invite', body: z.strictObject({
      email, /** The account is set up now, and the person only chooses a password. */ name: name.optional(), groupIds: z.array(idSchema('group')).max(100).default([]), byMail,
    }),
  },
  listInvites: { method: 'GET', path: '/api/v1/users/invites', summary: 'Invites that are still open', guard: manage },
  sendInviteAgain: { method: 'POST', path: '/api/v1/users/invites/:inviteId/send', summary: 'Send an invite with a new link; the old one stops working', guard: manageWithin, confirm: true, audit: 'invite' },
  removeInvite: { method: 'DELETE', path: '/api/v1/users/invites/:inviteId', summary: 'Withdraw an invite', guard: manageStop, audit: 'removeInvite' },
  updateUser: {
    method: 'PATCH', path: '/api/v1/users/:userId', summary: 'Rename, suspend or restore',
    guard: manageStop, confirm: true, audit: 'updateUser', body: z.strictObject({ name: name.optional(), suspended: z.boolean().optional() }),
  },
  removeUser: { method: 'DELETE', path: '/api/v1/users/:userId', summary: 'Remove a user; their records stay', guard: manageStop, confirm: true, audit: 'removeUser' },
  createResetLink: { method: 'POST', path: '/api/v1/users/:userId/reset', summary: 'Create a link to set a new password, and send it', guard: manageWithin, confirm: true, audit: 'createResetLink', body: z.strictObject({ byMail }) },
  removeSecondFactor: { method: 'DELETE', path: '/api/v1/users/:userId/totp', summary: 'For someone who lost phone and recovery codes', guard: manageWithin, confirm: true, audit: 'removeSecondFactor' },
  listSessions: { method: 'GET', path: '/api/v1/users/:userId/sessions', summary: 'Open sessions of a user', guard: manage },
  endSession: { method: 'DELETE', path: '/api/v1/users/:userId/sessions/:sessionId', summary: 'End a session', guard: manageStop, audit: 'endSession' },
  listGroups: { method: 'GET', path: '/api/v1/groups', summary: 'All groups', guard: manage },
  createGroup: { method: 'POST', path: '/api/v1/groups', summary: 'Create a group', guard: manage, audit: 'createGroup', body: z.strictObject({ name }) },
  updateGroup: {
    method: 'PATCH', path: '/api/v1/groups/:groupId', takes: 'large', summary: 'Rename, add or remove members',
    guard: manageStop, confirm: true, audit: 'updateGroup', body: z.strictObject({
      name: name.optional(), add: members.optional(), remove: members.optional(),
      /** The complete new list, instead of `add` and `remove`. */ userIds: members.optional(), ifRevision: revisionSchema.optional(),
    }).refine(({ add, remove, userIds }) => userIds === undefined || (add === undefined && remove === undefined), 'Send either the whole list or what to add and remove')
      .refine(({ add, remove }) => !add?.some((id) => remove?.includes(id)), 'Someone is to be added and removed'),
  },
  removeGroup: { method: 'DELETE', path: '/api/v1/groups/:groupId', summary: 'Remove a group', guard: manageStop, confirm: true, audit: 'removeGroup' },
  readSettings: { method: 'GET', path: '/api/v1/settings', summary: 'Installation settings', guard: manageSettings },
  updateSettings: { method: 'PATCH', path: '/api/v1/settings', summary: 'Change them; the audit log keeps old and new values', guard: manageSettings, confirm: true, audit: 'updateSettings', body: settingsSchema.partial() },
  readAudit: { method: 'GET', path: '/api/v1/audit', summary: 'Audit log', guard: manage, query: z.strictObject({ before: z.coerce.number().int().optional(), userId: idSchema('user').optional(), action: z.string().max(60).optional() }) },
} satisfies Record<string, Route>;
