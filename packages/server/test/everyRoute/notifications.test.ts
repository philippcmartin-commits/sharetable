import type { NotificationRouteName } from '@sharetable/shared';
import { everyRoute, inBase, inTable, installation, own } from './matrix.ts';
import type { Case } from './matrix.ts';

const server = { host: 'mail.example.com', port: 465, encryption: 'tls', user: 'sender', password: 'invented-Words-17', sender: { address: 'tables@example.com', name: 'Tables' } };
/** The own level needs no more than a look at the base, for which one table is enough. Tokens have no notifications. */
const looking = (reads: boolean) => inBase('viewer', { reads, but: { tableOnly: 'yes' } });
const cases: Record<NotificationRouteName, Case> = {
  listInbox: { expected: own({ reads: true }), request: () => ['/me/inbox'] },
  countInbox: { expected: own({ reads: true }), request: () => ['/me/inbox/count'] },
  markRead: { alone: true, expected: own(), request: () => ['/me/inbox/read', { ids: ['ntfAAAAAAAAAAAAAA'] }] },
  readNotificationSettings: { expected: own({ reads: true }), request: () => ['/me/notifications'] },
  updateNotificationSettings: { alone: true, expected: own(), request: () => ['/me/notifications', { general: 'following', email: 'daily' }] },
  readBaseNotifications: { expected: looking(true), request: (t) => [`/bases/${t.base}/notifications`] },
  setBaseNotifications: { alone: true, expected: looking(false), request: (t) => [`/bases/${t.base}/notifications`, { level: 'all' }] },
  readRecordNotifications: { expected: inTable('viewer', { reads: true }), request: (t) => [`${t.inTable}/records/${t.record}/notifications`] },
  setRecordNotifications: { alone: true, expected: inTable('viewer'), request: (t) => [`${t.inTable}/records/${t.record}/notifications`, { following: true, level: 'off' }] },

  readMailServer: { expected: installation('settings'), request: () => ['/mail-server'] },
  setMailServer: { alone: true, expected: installation('settings'), request: () => ['/mail-server', server] },
  removeMailServer: { alone: true, expected: installation('settings'), request: () => ['/mail-server'] },
  // Without a server nothing is sent. With one: test/mail.
  sendTestMail: { alone: true, through: 'conflict', expected: installation('settings'), request: () => ['/mail-server/test'] },
  listMailLog: { expected: installation('settings'), request: () => ['/mail-server/log'] },
};
everyRoute(cases);
