import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { savedAlone, savedTogether } from '../../db/together.ts';
import { linkMails } from '../mail/links.ts';
import { aiTables } from './ai.ts';
import { auditTable } from './audit.ts';
import { devicesTable } from './devices.ts';
import { groupsTable } from './groups.ts';
import { holdersOf } from './holders.ts';
import { installationTables } from './installation.ts';
import { limitsTable } from './limits.ts';
import { linksTable } from './links.ts';
import { secondFactorTables } from './secondFactor.ts';
import { sessionsTable } from './sessions.ts';
import { ssoProvidersTable } from './ssoProviders.ts';
import { ssoStartsTable } from './ssoStarts.ts';
import { ssoTiesTable } from './ssoTies.ts';
import { tokensTable } from './tokens.ts';
import { usersTable } from './users.ts';

/** Everything src/accounts may do with the database. Rights are checked there, not here. */
export function accountData(db: Database) {
  return {
    /** All or nothing. Not nestable, and nothing inside may wait. */
    transaction: <T>(work: () => T): T => inTransaction(db, work),
    /** Every transaction inside `work` saves the companion too. */ together: savedTogether,
    /** For what a request only sets off. */ alone: savedAlone,
    ai: aiTables(db),
    audit: auditTable(db),
    devices: devicesTable(db),
    groups: groupsTable(db),
    holders: holdersOf(db),
    installation: installationTables(db),
    limits: limitsTable(db),
    links: linksTable(db),
    mails: linkMails(db),
    secondFactor: secondFactorTables(db),
    sessions: sessionsTable(db),
    /** Signing in with another provider. */ sso: { providers: ssoProvidersTable(db), ties: ssoTiesTable(db), starts: ssoStartsTable(db) },
    tokens: tokensTable(db),
    users: usersTable(db),
  };
}
export type AccountData = ReturnType<typeof accountData>;
