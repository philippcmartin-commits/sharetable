import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** Of a person only who it is: the address is the one of their account when the mail goes out. */
export type StoredReceiver = { address: string } | { userId: Id<'user'>; name: string };

/** null: the account is closed. */
export function accountAddress(db: Database, userId: Id<'user'>): { address: string; name: string } | null {
  const row = prepared(db, "SELECT email, name FROM users WHERE id = ? AND status = 'active'").get(userId);
  return row ? { address: String(row['email']), name: String(row['name']) } : null;
}
/** As it stands in the head of a mail. */
export const addressOf = (db: Database, one: StoredReceiver): { address: string; name: string } | null => ('userId' in one ? accountAddress(db, one.userId) : { address: one.address, name: '' });
