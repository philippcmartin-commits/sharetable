import { newId } from '@sharetable/shared';
import type { Id, SyncNews } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import { placeFor } from './places.ts';
import { readSync } from './rows.ts';
import type { Sync } from './rows.ts';

type Telling = Pick<RecordStore, 'db' | 'nowMs' | 'managersNow'>;
/** Inside the transaction of what it tells. */
function tell(db: Database, nowMs: number, { userId, syncId, kind, count }: { userId: Id<'user'>; syncId: Id<'sync'>; kind: SyncNews['kind']; count: number }): void {
  prepared(db, `INSERT INTO sync_news (user_id, sync_id, kind, id, count, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (user_id, sync_id, kind)
    DO UPDATE SET id = excluded.id, at = excluded.at, count = excluded.count + CASE WHEN read_at IS NULL THEN count ELSE 0 END, read_at = NULL`)
    .run(userId, syncId, kind, newId('notification'), count, new Date(nowMs).toISOString());
}
/** The people who manage access in one of the two bases, except whoever did it. Answers who was told. */
export function tellPaused({ db, nowMs, managersNow }: Telling, { id, source, copy }: Sync, by: Id<'user'> | null): Id<'user'>[] {
  const people = [...new Set([source.baseId, copy.baseId].flatMap((baseId) => managersNow?.(baseId) ?? []))].filter((userId) => userId !== by);
  for (const userId of people) tell(db, nowMs, { userId, syncId: id, kind: 'paused', count: 1 });
  return people;
}
/** Records that this person made or changed in the copy have left it, because they don't match its conditions. */
export const tellLeft = ({ db, nowMs }: Telling, syncId: Id<'sync'>, userId: Id<'user'>, count: number): void => { tell(db, nowMs, { userId, syncId, kind: 'left', count }); };

/** As far as the person can still open that side. A sync that goes on again is no news. While they view as somebody else there is none. */
export function newsOf({ db, managersNow }: Telling, gate: Gate, userId: Id<'user'>): SyncNews[] {
  if (gate.actor.kind !== 'user' || gate.actor.viewingAs) return [];
  return prepared(db, 'SELECT id, sync_id, kind, count, at, read_at FROM sync_news WHERE user_id = ? ORDER BY read_at IS NOT NULL, at DESC, id').all(userId).flatMap((row): SyncNews[] => {
    const sync = readSync(db, row['sync_id'] as Id<'sync'>);
    const kind = row['kind'] as SyncNews['kind'];
    if (!sync || (kind === 'paused' && sync.reason === null)) return [];
    const ends = kind === 'left' ? [sync.copy] : [sync.copy, sync.source].filter(({ baseId }) => managersNow?.(baseId).includes(userId));
    const place = ends.map((end) => placeFor(db, gate, end)).find((one) => one !== null);
    return place ? [{ id: row['id'] as Id<'notification'>, kind, syncId: sync.id, ...place, reason: kind === 'paused' ? sync.reason : null, count: Number(row['count']), at: String(row['at']), unread: row['read_at'] === null }] : [];
  });
}
/** Inside a transaction. What came since the person looked has another ID and stays unread. */
export function readNews({ db, nowMs }: Pick<Telling, 'db' | 'nowMs'>, userId: Id<'user'>, ids: readonly Id<'notification'>[]): void {
  prepared(db, 'UPDATE sync_news SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (SELECT value FROM json_each(?))').run(new Date(nowMs).toISOString(), userId, JSON.stringify(ids));
}
