import type { Id } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { limitsOf } from '../syncs/limits.ts';
import type { SyncLimits } from '../syncs/limits.ts';
import { grantChanges, grantQueries } from './grants.ts';
import { newsQueries } from './news.ts';
import { peopleQueries } from './people.ts';
import { placeQueries } from './places.ts';
import { ruleChanges, ruleQueries } from './rules.ts';
import { secretQueries } from './secrets.ts';
import { createStatements } from './statements.ts';
import { viewLinkQueries } from './viewLinks.ts';

/** Everything the access service reads and writes. Every call reads the current state; nothing is kept here. */
export function createAccessStore(db: Database) {
  const sql = createStatements(db);
  return {
    ...peopleQueries(sql), ...placeQueries(sql), ...grantQueries(sql), ...ruleQueries(sql), ...secretQueries(sql), ...newsQueries(sql), ...viewLinkQueries(sql), ...grantChanges(sql), ...ruleChanges(sql),
    /** null: the table is no copy of one in another base. */ syncLimits: (tableId: Id<'table'>): SyncLimits | null => limitsOf(db, tableId),
    /**
     * All or nothing. Inside a transaction that is already open the work joins it, so that a route can end sessions and
     * write the audit log in the same one. Then an error must reach whoever opened it.
     */
    transaction: <T>(work: () => T): T => (db.isTransaction ? work() : inTransaction(db, work)),
  };
}
export type AccessStore = ReturnType<typeof createAccessStore>;
