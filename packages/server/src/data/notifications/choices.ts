import { DEFAULT_LEVEL } from '@sharetable/shared';
import type { BaseNotifications, EmailChoice, GeneralLevel, Id, NotificationLevel, NotificationSettings, RecordLevel, RecordNotifications } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { nextAtHour } from '../../time/zones.ts';
import type { Gate } from '../gate.ts';
import { prepared } from '../memory/statements.ts';
import { readAttached } from '../records/attached.ts';
import { refuseReadOnly } from '../records/request.ts';
import type { RecordStore } from '../records/store.ts';
import { chooseLevel, chosenBy, effective } from './levels.ts';

type UserId = Id<'user'>;
type RecordPlace = { tableId: Id<'table'>; recordId: Id<'record'> };
/** When the daily mail goes out, by the clock of the person. */
export const DAILY_HOUR = 8;

/** What somebody has chosen for themselves. `opens`: bases they can open now; about others they don't even hear that they exist. */
export function notificationSettings(db: Database, userId: UserId, opens: (id: Id<'base'>) => boolean): NotificationSettings {
  const levels = prepared(db, 'SELECT base_id, level FROM notification_levels WHERE user_id = ? AND record_id IS NULL ORDER BY base_id').all(userId);
  const mail = prepared(db, 'SELECT choice, time_zone FROM mail_choices WHERE user_id = ?').get(userId);
  return {
    general: (levels.find((row) => row['base_id'] === null)?.['level'] ?? DEFAULT_LEVEL) as GeneralLevel,
    bases: levels.flatMap((row) => (row['base_id'] !== null && opens(row['base_id'] as Id<'base'>) ? [{ baseId: row['base_id'] as Id<'base'>, level: row['level'] as NotificationLevel }] : [])),
    email: (mail?.['choice'] ?? 'off') as EmailChoice, timeZone: (mail?.['time_zone'] ?? null) as string | null,
    emailPossible: prepared(db, 'SELECT 1 FROM mail_server').get() !== undefined,
  };
}

interface SettingsChange { general?: GeneralLevel | undefined; email?: EmailChoice | undefined; timeZone?: string | null | undefined }
/** `serverZone` counts for whoever has chosen no time zone. */
export function changeNotificationSettings(db: Database, userId: UserId, { general, email, timeZone }: SettingsChange, { nowMs, serverZone }: { nowMs: number; serverZone: string }): void {
  inTransaction(db, () => {
    if (general !== undefined) chooseLevel(db, userId, { baseId: null, recordId: null }, general);
    if (email === undefined && timeZone === undefined) return;
    const row = prepared(db, 'SELECT choice, time_zone, since, next_daily_at FROM mail_choices WHERE user_id = ?').get(userId);
    const before = { choice: (row?.['choice'] ?? 'off') as EmailChoice, zone: (row?.['time_zone'] ?? null) as string | null };
    const [choice, zone] = [email ?? before.choice, timeZone === undefined ? before.zone : timeZone];
    // Whoever turns mails on doesn't want everything from before in the first one.
    const [now, sinceBefore] = [new Date(nowMs).toISOString(), String(row?.['since'] ?? '')];
    const since = choice === 'off' ? null : before.choice === 'off' || sinceBefore > now ? now : sinceBefore;
    const isSame = choice === before.choice && zone === before.zone && row?.['next_daily_at'];
    const next = choice !== 'daily' ? null : isSame ? row['next_daily_at'] ?? null : new Date(nextAtHour(nowMs, DAILY_HOUR, zone ?? serverZone)).toISOString();
    prepared(db, `INSERT INTO mail_choices (user_id, choice, time_zone, since, next_daily_at) VALUES (?1, ?2, ?3, ?4, ?5)
      ON CONFLICT (user_id) DO UPDATE SET choice = ?2, time_zone = ?3, since = ?4, next_daily_at = ?5`).run(userId, choice, zone, since, next);
  });
}

/** The caller has checked that the person can open the base. */
export function baseNotifications(db: Database, userId: UserId, baseId: Id<'base'>): BaseNotifications {
  const chosen = chosenBy(db, baseId, [userId], [])(userId, 'rec');
  return { level: chosen.base, effective: effective({ ...chosen, record: null }) };
}
export function setBaseLevel(db: Database, userId: UserId, baseId: Id<'base'>, level: NotificationLevel | null): void {
  inTransaction(db, () => { chooseLevel(db, userId, { baseId, recordId: null }, level); });
}

/** For whoever sees the record. `userId` is the signed-in person, also while they view as somebody else. */
export function recordNotifications(store: RecordStore, gate: Gate, userId: UserId, place: RecordPlace): RecordNotifications {
  return readAttached(store, gate, place, ({ db, schema }) => {
    const chosen = chosenBy(db, schema.id, [userId], [place.recordId])(userId, place.recordId);
    return { following: prepared(db, 'SELECT 1 FROM follows WHERE user_id = ? AND record_id = ?').get(userId, place.recordId) !== undefined, level: chosen.record as RecordLevel | null, effective: effective(chosen) };
  });
}
/** Following and muting are nobody else's business: no right to write is needed, no event is written, and nobody hears of it. */
export function setRecordNotifications(store: RecordStore, gate: Gate, userId: UserId, place: RecordPlace, { following, level }: { following?: boolean | undefined; level?: RecordLevel | null | undefined }): RecordNotifications {
  refuseReadOnly(gate);
  readAttached(store, gate, place, ({ db, schema }) => {
    inTransaction(db, () => {
      if (following === true) prepared(db, 'INSERT INTO follows (user_id, record_id, since) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(userId, place.recordId, new Date(store.nowMs).toISOString());
      if (following === false) prepared(db, 'DELETE FROM follows WHERE user_id = ? AND record_id = ?').run(userId, place.recordId);
      if (level !== undefined) chooseLevel(db, userId, { baseId: schema.id, recordId: place.recordId }, level);
    });
  });
  return recordNotifications(store, gate, userId, place);
}
