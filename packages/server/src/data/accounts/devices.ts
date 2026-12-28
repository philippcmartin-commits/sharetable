import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';

/** Browsers that have signed in before. They only decide which slow-down counts, never whether someone is let in. */
export function devicesTable(db: Database) {
  const known = db.prepare('SELECT 1 FROM known_devices WHERE secret_hash = ? AND user_id = ? AND last_used_at > ?');
  const add = db.prepare('INSERT INTO known_devices (secret_hash, user_id, created_at, last_used_at) VALUES (?, ?, ?, ?)');
  const touch = db.prepare('UPDATE known_devices SET last_used_at = ? WHERE secret_hash = ?');
  const trim = db.prepare(`DELETE FROM known_devices WHERE user_id = ?1 AND secret_hash NOT IN (
    SELECT secret_hash FROM known_devices WHERE user_id = ?1 ORDER BY last_used_at DESC, rowid DESC LIMIT ?2)`);
  const removeOfUser = db.prepare('DELETE FROM known_devices WHERE user_id = ?');
  const removeOld = db.prepare('DELETE FROM known_devices WHERE last_used_at <= ?');
  return {
    isKnown: (userId: Id<'user'>, secretHash: string, usedAfter: string): boolean => known.get(secretHash, userId, usedAfter) !== undefined,
    /** Keeps only the newest `keep` of this person. */
    add(userId: Id<'user'>, secretHash: string, at: string, keep: number): void { add.run(secretHash, userId, at, at); trim.run(userId, keep); },
    touch(secretHash: string, at: string): void { touch.run(at, secretHash); },
    removeOfUser(userId: Id<'user'>): void { removeOfUser.run(userId); },
    removeOld(usedBefore: string): void { removeOld.run(usedBefore); },
  };
}
