import { listMailLogSchema, updateMailServerSchema } from '../mail.ts';
import { listInboxSchema, markReadSchema, setBaseLevelSchema, setRecordNotificationsSchema, updateNotificationSettingsSchema } from '../notifications.ts';
import type { Route } from '../routeTypes.ts';

const own = (why: string) => ({ kind: 'signedIn', why }) as const;
const manageSettings = { kind: 'permission', permissions: ['settings.manage'], scope: 'installation' } as const;
const ofRecord = { path: '/api/v1/bases/:baseId/tables/:tableId/records/:recordId/notifications', guard: { kind: 'permission', permissions: ['record.read'], scope: 'tableId' }, doors: true } as const;
const ofBase = { path: '/api/v1/bases/:baseId/notifications', guard: own('own level; the handler looks whether the person can open the base, for which one table is enough') } as const;

export const notificationRoutes = {
  listInbox: { method: 'GET', path: '/api/v1/me/inbox', summary: 'Own notifications by record, unread first, in pages', guard: own('own inbox, read with the rights of now'), query: listInboxSchema },
  countInbox: { method: 'GET', path: '/api/v1/me/inbox/count', summary: 'How many own notifications are unread', guard: own('own inbox, read with the rights of now') },
  markRead: { method: 'POST', path: '/api/v1/me/inbox/read', summary: 'Mark some, those of a record, or all as read', guard: own('own inbox'), body: markReadSchema },
  readNotificationSettings: { method: 'GET', path: '/api/v1/me/notifications', summary: 'Own levels and choice for emails', guard: own('own settings') },
  updateNotificationSettings: { method: 'PATCH', path: '/api/v1/me/notifications', summary: 'Change the general level, emails and time zone', guard: own('own settings'), body: updateNotificationSettingsSchema },
  readBaseNotifications: { method: 'GET', ...ofBase, summary: 'Own level for this base' },
  setBaseNotifications: { method: 'PUT', ...ofBase, summary: 'Set or take away the own level for this base', body: setBaseLevelSchema },
  readRecordNotifications: { method: 'GET', ...ofRecord, summary: 'Whether the person follows this record, and its own level' },
  setRecordNotifications: { method: 'PUT', ...ofRecord, summary: 'Follow, mute or give it a level, for oneself', body: setRecordNotificationsSchema },

  readMailServer: { method: 'GET', path: '/api/v1/mail-server', summary: 'The mail server, without its password', guard: manageSettings },
  setMailServer: { method: 'PUT', path: '/api/v1/mail-server', summary: 'Enter a mail server, which turns emails on', guard: manageSettings, confirm: true, audit: 'setMailServer', body: updateMailServerSchema },
  removeMailServer: { method: 'DELETE', path: '/api/v1/mail-server', summary: 'Turn emails off and forget the server and its password', guard: manageSettings, confirm: true, audit: 'removeMailServer' },
  sendTestMail: { method: 'POST', path: '/api/v1/mail-server/test', summary: 'Send a mail to the own address and say how it went', guard: manageSettings },
  listMailLog: { method: 'GET', path: '/api/v1/mail-server/log', summary: 'Deliveries without contents, newest first', guard: manageSettings, query: listMailLogSchema },
} satisfies Record<string, Route>;
