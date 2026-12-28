import { newId } from '@sharetable/shared';
import type { Id, InboxPage, NotificationLevel, Permission } from '@sharetable/shared';
import { createComment } from '../../src/data/comments/write.ts';
import type { Gate } from '../../src/data/gate.ts';
import { chooseLevel } from '../../src/data/notifications/levels.ts';
import { countUnread, listInbox } from '../../src/data/notifications/inbox.ts';
import { updateRecords } from '../../src/data/records/write.ts';
import { baseId, gate, p, tables, users, world } from '../records/fixture.ts';
import type { Rights, World } from '../records/fixture.ts';

const { projects, tasks } = tables;
type UserId = Id<'user'>;
const may = (...permissions: Permission[]) => ({ [projects]: permissions, [tasks]: permissions });

/** Ada writes, Ben and Cleo hear of it. `rights` can be changed at any time, and count from the next look on, as with the real access service. */
export function people(prepare: (w: World) => void = () => {}) {
  const rights = new Map<UserId, Rights>();
  const gateOf = (userId: UserId): Gate => gate({ userId, permissions: may('record.read', 'record.create', 'record.update', 'record.delete', 'comment.create'), ...rights.get(userId) });
  const w: World = world({ gateOf });
  prepare(w);
  const cleo = newId('user');
  w.db.prepare("INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, 'cleo@example.com', 'Cleo', 'x', 'active', 't')").run(cleo);
  const who = { ada: users.ada, ben: users.ben, cleo };
  const [house = 'recX', garden = 'recX'] = w.create(projects, { [p.name]: 'House' }, { [p.name]: 'Garden' });
  const at = (recordId: Id<'record'> = house) => ({ tableId: projects, recordId });
  return {
    w, rights, gateOf, who, house, garden, at,
    say(text: string, { by = who.ada, on = house, replyTo = null }: { by?: UserId; on?: Id<'record'>; replyTo?: Id<'comment'> | null } = {}) { w.clock.ms += 1000; return createComment(w.store, gateOf(by), { ...at(on), text, replyTo }); },
    set(fields: Record<string, unknown>, by = who.ada, on = house): void { w.clock.ms += 1000; updateRecords(w.store, gateOf(by), { tableId: projects, records: [{ id: on, fields }] }); },
    level(userId: UserId, place: 'general' | 'base' | 'record', level: NotificationLevel | null): void { chooseLevel(w.db, userId, { baseId: place === 'general' ? null : baseId, recordId: place === 'record' ? house : null }, level); },
    follow(userId: UserId, recordId = house): void { w.db.prepare("INSERT INTO follows VALUES (?, ?, 't')").run(userId, recordId); },
    inbox: (userId: UserId, before?: string): InboxPage => listInbox(w.store, gateOf(userId), userId, before),
    unread: (userId: UserId): number => countUnread(w.store, gateOf(userId), userId),
    /** Newest first. */ reasons: (userId: UserId): string[] => listInbox(w.store, gateOf(userId), userId).records.flatMap(({ entries }) => entries.map(({ reason }) => reason)),
    stored: () => w.db.prepare('SELECT * FROM notifications ORDER BY seq').all(),
  };
}
export const mention = (userId: UserId): string => `@[${userId}]`;
