import { accounts } from './0001-accounts.ts';
import { content } from './0002-content.ts';
import { automations } from './0003-automations.ts';
import { notifications } from './0004-notifications.ts';
import { scripts } from './0005-scripts.ts';
import { network } from './0006-network.ts';
import { ai } from './0007-ai.ts';
import { backups } from './0008-backups.ts';
import { moving } from './0009-moving.ts';
import { duplicating } from './0010-duplicating.ts';
import { syncs } from './0011-syncs.ts';
import { extensions } from './0012-extensions.ts';
import { secretSharing } from './0013-secret-sharing.ts';
import { tokenTables } from './0014-token-tables.ts';
import { languages } from './0015-languages.ts';
import { sso } from './0016-sso.ts';
import { mailLinks } from './0017-mail-links.ts';
import { automationMail } from './0018-automation-mail.ts';
import { accessNews } from './0019-access-news.ts';
import { syncNames } from './0020-sync-names.ts';
import { viewLinks } from './0021-view-links.ts';
import { sharing } from './0022-sharing.ts';
import { looks } from './0023-looks.ts';
import { changingByLink } from './0024-changing-by-link.ts';
import { timeZones } from './0025-time-zones.ts';
import { readyAccounts } from './0026-ready-accounts.ts';

export interface Migration { version: number; name: string; sql: string }

/** In order. 1 to 10 were given out with version 0.1.0, 11 to 20 with 0.2.0, 21 and 22 with 0.3.0. What was given out is never edited, only new ones are added. */
export const migrations: readonly Migration[] = [
  { version: 1, name: 'accounts', sql: accounts },
  { version: 2, name: 'content', sql: content },
  { version: 3, name: 'automations', sql: automations },
  { version: 4, name: 'notifications', sql: notifications },
  { version: 5, name: 'scripts', sql: scripts },
  { version: 6, name: 'network', sql: network },
  { version: 7, name: 'ai', sql: ai },
  { version: 8, name: 'backups', sql: backups },
  { version: 9, name: 'moving', sql: moving },
  { version: 10, name: 'duplicating', sql: duplicating },
  { version: 11, name: 'syncs', sql: syncs },
  { version: 12, name: 'extensions', sql: extensions },
  { version: 13, name: 'secretSharing', sql: secretSharing },
  { version: 14, name: 'tokenTables', sql: tokenTables },
  { version: 15, name: 'languages', sql: languages },
  { version: 16, name: 'sso', sql: sso },
  { version: 17, name: 'mailLinks', sql: mailLinks },
  { version: 18, name: 'automationMail', sql: automationMail },
  { version: 19, name: 'accessNews', sql: accessNews },
  { version: 20, name: 'syncNames', sql: syncNames },
  { version: 21, name: 'viewLinks', sql: viewLinks },
  { version: 22, name: 'sharing', sql: sharing },
  { version: 23, name: 'looks', sql: looks },
  { version: 24, name: 'changingByLink', sql: changingByLink },
  { version: 25, name: 'timeZones', sql: timeZones },
  { version: 26, name: 'readyAccounts', sql: readyAccounts },
];
