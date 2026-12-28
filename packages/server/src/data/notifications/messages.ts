import { newId, sourcesIn } from '@sharetable/shared';
import type { AutomationMessage, Id } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { countSending } from '../automations/sent.ts';
import type { Limits, Over } from '../automations/sent.ts';
import type { Gate } from '../gate.ts';
import { nameOf, primaryOf } from '../memory/names.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import { readConfig, storedInterfaces, storedPages } from '../pages/stored.ts';
import type { RecordStore } from '../records/store.ts';
import { chosenBy, effective } from './levels.ts';
import { textFor } from './messageParts.ts';
import type { MessagePart } from './messageParts.ts';
import type { Place } from './notices.ts';

type UserId = Id<'user'>;
type PlaceOf = (id: Id<'base'>) => Place | null;
/** In the list of the inbox. Older ones are still counted by nobody: they are gone after a while. */
const SHOWN = 200;
/** Characters of one message in the inbox and in a mail. */
const LONGEST = 1000;

/** Whether this person gets into the base at all: through a role, or through a page of an interface. */
export function getsIn(db: Database, gate: Gate, baseId: Id<'base'>): boolean {
  if (gate.knowsPeople(baseId)) return true;
  return storedInterfaces(db, baseId).some(({ id }) => storedPages(db, id).some((page) => {
    const config = readConfig(page.published);
    return config !== null && sourcesIn(config).some(({ item, source }) => gate.through({ via: 'page', pageId: page.id, draft: false, ...(item === null ? {} : { item }) }).table(source.tableId).permissions.size > 0);
  }));
}

interface NewMessage { baseId: Id<'base'>; automationId: Id<'automation'>; parts: readonly MessagePart[]; record: { tableId: Id<'table'>; id: Id<'record'> } | null }
/** In one transaction with `alongside`, which saves the result of the step. Answers who has it now, or the limit that it would go beyond, and then nothing was stored. */
export function tellMessage(
  db: Database, nowMs: number, limits: Limits, message: NewMessage & { causedBy: Id<'record'> | null }, people: readonly UserId[], alongside: () => void,
): { told: UserId[] } | { over: Over } {
  return inTransaction(db, () => {
    const over = countSending(db, nowMs, limits, { kind: 'notice', automationId: message.automationId, recordId: message.causedBy, count: people.length });
    if (over) return { over };
    const told = store(db, nowMs, message, people);
    alongside();
    return { told };
  });
}
/** Whoever has turned off notifications for the record, the base or everything is passed over. */
function store(db: Database, nowMs: number, { baseId, automationId, parts, record }: NewMessage, people: readonly UserId[]): UserId[] {
  const chosen = chosenBy(db, baseId, people, record ? [record.id] : []);
  const told = people.filter((userId) => effective(chosen(userId, record?.id ?? 'rec')) !== 'off');
  if (told.length === 0) return [];
  const [id, at] = [newId('notification'), new Date(nowMs).toISOString()];
  prepared(db, 'INSERT INTO automation_messages (id, base_id, automation_id, parts, table_id, record_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, baseId, automationId, JSON.stringify(parts), record?.tableId ?? null, record?.id ?? null, at);
  for (const userId of told) prepared(db, 'INSERT INTO automation_message_readers (id, message_id, user_id, at) VALUES (?, ?, ?, ?)').run(newId('notification'), id, userId, at);
  return told;
}

const COLUMNS = `SELECT r.id, r.at, r.read_at, m.base_id, m.parts, m.table_id, m.record_id, b.name AS base_name FROM automation_message_readers r JOIN automation_messages m ON m.id = r.message_id
  JOIN bases b ON b.id = m.base_id WHERE r.user_id = ?1`;
/** What this person may read now, unread ones first. While they view as somebody else there is none. */
export function messagesOf({ db }: Pick<RecordStore, 'db'>, gate: Gate, placeOf: PlaceOf, userId: UserId): AutomationMessage[] {
  if (gate.actor.kind !== 'user' || gate.actor.viewingAs) return [];
  return described(db, gate, placeOf, prepared(db, `${COLUMNS} ORDER BY r.read_at IS NOT NULL, r.seq DESC LIMIT ${SHOWN}`).all(userId));
}
/** What a mail is about: still unread, and not muted since. In the order in which it came. */
export function messagesInMail({ db }: Pick<RecordStore, 'db'>, gate: Gate, placeOf: PlaceOf, userId: UserId, mailId: Id<'mail'>): AutomationMessage[] {
  return described(db, gate, placeOf, prepared(db, `${COLUMNS} AND r.mail_id = ?2 AND r.read_at IS NULL ORDER BY r.seq`).all(userId, mailId).filter((row) => {
    const [baseId, recordId] = [row['base_id'] as Id<'base'>, row['record_id'] as Id<'record'> | null];
    return effective(chosenBy(db, baseId, [userId], recordId ? [recordId] : [])(userId, recordId ?? 'rec')) !== 'off';
  }));
}
function described(db: Database, gate: Gate, placeOf: PlaceOf, rows: readonly Row[]): AutomationMessage[] {
  const open = new Map<Id<'base'>, Place | null>();
  return rows.flatMap((row): AutomationMessage[] => {
    const baseId = row['base_id'] as Id<'base'>;
    let place = open.get(baseId);
    if (place === undefined) open.set(baseId, place = getsIn(db, gate, baseId) ? placeOf(baseId) : null);
    if (!place) return [];
    const text = [...textFor(JSON.parse(String(row['parts'])) as MessagePart[], place, gate)];
    return [{
      id: row['id'] as Id<'notification'>, baseId, baseName: String(row['base_name']), text: text.length > LONGEST ? `${text.slice(0, LONGEST).join('')}…` : text.join(''), at: String(row['at']), unread: row['read_at'] === null,
      record: row['record_id'] === null ? null : recordFor(place, row['table_id'] as Id<'table'>, row['record_id'] as Id<'record'>),
    }];
  });
}
/** null: this person can't open it, or it is gone. */
function recordFor({ stage, spots }: Place, tableId: Id<'table'>, recordId: Id<'record'>): AutomationMessage['record'] {
  const record = stage.record(tableId, recordId);
  const spot = record && spots.find(record, null);
  if (!record || !spot) return null;
  const primary = primaryOf(stage, tableId);
  return {
    tableId, recordId, name: primary && spot.sight.field(tableId, primary.id) !== 'hidden' ? nameOf(stage, record) : null,
    ...(spot.page ? { page: { interfaceId: spot.page.interfaceId, pageId: spot.page.pageId, item: spot.page.item } } : {}),
  };
}
/** Inside a transaction. */
export function readMessages({ db, nowMs }: Pick<RecordStore, 'db' | 'nowMs'>, userId: UserId, ids: readonly Id<'notification'>[]): void {
  prepared(db, 'UPDATE automation_message_readers SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (SELECT value FROM json_each(?))').run(new Date(nowMs).toISOString(), userId, JSON.stringify(ids));
}
