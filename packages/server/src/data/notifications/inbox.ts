import { AppError, INBOX_ENTRIES, INBOX_PAGE, INBOX_TEXT } from '@toastable/shared';
import type { AutomationMessage, Id, InboxEntry, InboxPage, InboxRecord, MarkRead } from '@toastable/shared';
import { readAccessNews } from '../access/news.ts';
import { alertsOf, readAlerts } from '../automations/alerts.ts';
import { readWarnings, warningsOf } from '../backups/warnings.ts';
import { inTransaction } from '../../db/open.ts';
import { namedBeside, namesFor } from '../comments/mentions.ts';
import type { Gate } from '../gate.ts';
import { nameOf, primaryOf } from '../memory/names.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import { newsOf, readNews } from '../syncs/news.ts';
import { peopleIn } from './assigned.ts';
import { chosenBy, effective } from './levels.ts';
import { messagesInMail, messagesOf, readMessages } from './messages.ts';
import { recordOf, spotOf, throughBases, visibleNotices } from './notices.ts';
import type { Notice, Place } from './notices.ts';

type UserId = Id<'user'>;
/** Everything one record has in the inbox. */
interface Pile { newest: Notice; newestUnread: Notice | null; notices: Notice[] }

type PlaceOf = (id: Id<'base'>) => Place | null;
/** What doesn't belong to a record. */
const besides = (store: RecordStore, gate: Gate, placeOf: PlaceOf, userId: UserId) => ({
  alerts: alertsOf(store, gate, userId), warnings: warningsOf(store, gate, userId), syncs: newsOf(store, gate, userId), messages: messagesOf(store, gate, placeOf, userId), access: store.accessNews?.(gate.actor) ?? [],
});
const NOTHING: ReturnType<typeof besides> = { alerts: [], warnings: [], syncs: [], messages: [], access: [] };
const unreadAmong = (all: ReturnType<typeof besides>): number => Object.values(all).flat().filter(({ unread }) => unread).length;
const unreadBesides = (...asked: Parameters<typeof besides>): number => unreadAmong(besides(...asked));

/** `gate` belongs to `userId`, or to the person they view as. */
export function countUnread(store: RecordStore, gate: Gate, userId: UserId): number {
  return throughBases(store, gate, (placeOf) => visibleNotices(store, placeOf, userId, 'unread').length + unreadBesides(store, gate, placeOf, userId));
}

/**
 * The inbox by record. While someone turns pages, the order stays that of the first page: `next` carries the newest entry of that moment, and later ones don't count.
 * A record that is read meanwhile moves to the second part, so it can come twice but never gets lost.
 */
export function listInbox(store: RecordStore, gate: Gate, userId: UserId, before?: string): InboxPage {
  const [part, start, last] = (before?.split('.') ?? []) as [('u' | 'r')?, Id<'notification'>?, Id<'notification'>?];
  return throughBases(store, gate, (placeOf) => {
    const all = visibleNotices(store, placeOf, userId, 'all');
    const upTo = start ?? all[0]?.id ?? null;
    const end = start ? placeInList(store, userId, start, 'before') : Infinity;
    const after = last ? placeInList(store, userId, last, 'before') : Infinity;
    const piles = pilesOf(all.filter(({ seq }) => seq <= end));
    const unread = part === 'r' ? [] : piles.filter(({ newestUnread }) => newestUnread && newestUnread.seq < after).sort((a, b) => (b.newestUnread?.seq ?? 0) - (a.newestUnread?.seq ?? 0));
    const read = piles.filter(({ newest, newestUnread }) => !newestUnread && (part !== 'r' || newest.seq < after)).sort((a, b) => b.newest.seq - a.newest.seq);
    const rest = [...unread, ...read];
    const page = rest.slice(0, INBOX_PAGE);
    const bottom = page.at(-1);
    const beside = besides(store, gate, placeOf, userId);
    const muted = mutedAmong(store, userId, page.map(({ newest }) => newest.recordId));
    return {
      records: page.map((pile) => describePile(store, gate, placeOf, pile, INBOX_ENTRIES, muted)),
      unread: all.filter(({ isRead }) => !isRead).length + unreadAmong(beside), upTo, ...(before === undefined ? beside : NOTHING),
      next: rest.length > INBOX_PAGE && bottom && upTo ? [bottom.newestUnread ? 'u' : 'r', upTo, (bottom.newestUnread ?? bottom.newest).id].join('.') : null,
    };
  });
}

/** What a mail is about: what is still unread, in sight and wanted at this moment, in the order in which it happened. */
export function noticesInMail(store: RecordStore, gate: Gate, userId: UserId, mailId: Id<'mail'>): InboxRecord[] {
  return throughBases(store, gate, (placeOf) => pilesOf(stillWanted(store, placeOf, userId, visibleNotices(store, placeOf, userId, 'inMail', mailId))).reverse()
    .map((pile) => { const about = describePile(store, gate, placeOf, pile, INBOX_ENTRIES, new Set()); return { ...about, entries: about.entries.reverse() }; }));
}

/** What automations tell this person in the mail. */
export const messagesFor = (store: RecordStore, gate: Gate, userId: UserId, mailId: Id<'mail'>): AutomationMessage[] => throughBases(store, gate, (placeOf) => messagesInMail(store, gate, placeOf, userId, mailId));

/** Without what was muted since, and without records the person was taken off again. The inbox still has them, but a mail comes to the person. */
function stillWanted({ db }: RecordStore, placeOf: PlaceOf, userId: UserId, notices: readonly Notice[]): Notice[] {
  const chosen = new Map([...Map.groupBy(notices, ({ baseId }) => baseId)].map(([baseId, list]) => [baseId, chosenBy(db, baseId, [userId], list.map(({ recordId }) => recordId))]));
  return notices.filter((notice) => {
    const { baseId, recordId, fieldId } = notice;
    const choices = chosen.get(baseId)?.(userId, recordId);
    if (choices && effective(choices) === 'off') return false;
    const place = placeOf(baseId);
    return fieldId === null || (place !== null && peopleIn(recordOf(place, notice)?.cells[fieldId]).includes(userId));
  });
}

/** Only entries that the person sees now, so nothing is marked that they were never shown. Answers how many are left. What is read keeps its first time. */
export function markRead(store: RecordStore, gate: Gate, userId: UserId, request: MarkRead): number {
  return throughBases(store, gate, (placeOf) => {
    const unread = visibleNotices(store, placeOf, userId, 'unread');
    const end = 'upTo' in request && request.upTo !== null ? placeInList(store, userId, request.upTo, 'upTo') : 0;
    const ids = new Set<string>('ids' in request ? request.ids : []);
    const chosen = unread.filter(({ id, seq, recordId }) => ('ids' in request ? ids.has(id) : seq <= end && (!('recordId' in request) || recordId === request.recordId)));
    const { db, nowMs } = store;
    const mark = 'UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (SELECT value FROM json_each(?))';
    const alerts = 'alerts' in request ? request.alerts : [];
    const warnings = 'warnings' in request ? request.warnings : [];
    const syncs = 'syncs' in request ? request.syncs : [];
    const messages = 'messages' in request ? request.messages : [];
    const access = 'access' in request ? request.access : [];
    if (chosen.length + alerts.length + warnings.length + syncs.length + messages.length + access.length > 0) {
      inTransaction(db, () => {
        prepared(db, mark).run(new Date(nowMs).toISOString(), userId, JSON.stringify(chosen.map(({ id }) => id)));
        readAlerts(store, userId, alerts);
        readWarnings(store, userId, warnings);
        readNews(store, userId, syncs);
        readMessages(store, userId, messages);
        readAccessNews(store, userId, access);
      });
    }
    return unread.length - chosen.length + unreadBesides(store, gate, placeOf, userId);
  });
}

function placeInList(store: RecordStore, userId: UserId, id: Id<'notification'>, path: string): number {
  const row = prepared(store.db, 'SELECT seq FROM notifications WHERE id = ? AND user_id = ?').get(id, userId);
  // Somebody else's answers the same as one that is gone or never was.
  if (!row) throw new AppError('invalidRequest', 'This entry is gone. Load the list again.', { path: [path] });
  return Number(row['seq']);
}
/** Newest first, as the notices come. */
function pilesOf(notices: readonly Notice[]): Pile[] {
  const piles = new Map<Id<'record'>, Pile>();
  for (const notice of notices) {
    const pile = piles.get(notice.recordId) ?? { newest: notice, newestUnread: null, notices: [] };
    pile.notices.push(notice);
    if (!notice.isRead) pile.newestUnread ??= notice;
    piles.set(notice.recordId, pile);
  }
  return [...piles.values()];
}
const mutedAmong = (store: RecordStore, userId: UserId, records: readonly Id<'record'>[]): ReadonlySet<unknown> =>
  new Set(prepared(store.db, "SELECT record_id FROM notification_levels WHERE user_id = ? AND level = 'off' AND record_id IN (SELECT value FROM json_each(?))").all(userId, JSON.stringify(records)).map((row) => row['record_id']));

/** Names and texts as they are now, for a pile that has passed `visibleNotices`. */
function describePile(store: RecordStore, gate: Gate, placeOf: PlaceOf, { newest, notices }: Pile, most: number, muted: ReadonlySet<unknown>): InboxRecord {
  const { baseId, tableId, recordId } = newest;
  const place = placeOf(baseId);
  const record = place && recordOf(place, newest);
  const spot = place && spotOf(place, newest);
  if (!place || !record || !spot) throw new Error(`Record ${recordId} was visible a moment ago`);
  const { stage } = place;
  const { sight, page } = spot;
  const primary = primaryOf(stage, tableId);
  return {
    baseId, tableId, recordId, muted: muted.has(recordId),
    baseName: String(prepared(store.db, 'SELECT name FROM bases WHERE id = ?').get(baseId)?.['name'] ?? ''), tableName: page?.name ?? stage.schema.tables.get(tableId)?.name ?? '',
    ...(page ? { page: { interfaceId: page.interfaceId, pageId: page.pageId, item: page.item } } : {}),
    name: primary && sight.field(tableId, primary.id) !== 'hidden' ? nameOf(stage, record) : null,
    unread: notices.filter(({ isRead }) => !isRead).length, total: notices.length,
    entries: notices.slice(0, most).map((notice) => describeEntry(store, gate, place, notice)),
  };
}
function describeEntry({ db }: RecordStore, gate: Gate, { stage }: Place, { id, reason, at, isRead, by, link, commentId, fieldId, baseId, recordId }: Notice): InboxEntry {
  const row = commentId && prepared(db, 'SELECT reply_to, text FROM comments WHERE id = ?').get(commentId);
  const text = row ? shortened(String(row['text'])) : '';
  const field = fieldId ? stage.schema.fields.get(fieldId) : undefined;
  return {
    id, reason, at, read: isRead, by: namedBeside(db, gate, { baseId, recordId })(by), ...(link !== null && gate.knowsPeople(baseId) ? { link } : {}),
    comment: commentId && row ? { id: commentId, replyTo: row['reply_to'] as Id<'comment'> | null, text, mentions: namesFor(db, gate, { baseId, recordId }, [text]) } : null,
    field: field ? { id: field.id, name: field.name } : null,
  };
}
/** Cuts no letter in two, and no mention. */
function shortened(text: string): string {
  const letters = [...text];
  return letters.length <= INBOX_TEXT ? text : `${letters.slice(0, INBOX_TEXT).join('').replace(/@\[[A-Za-z0-9]*$/, '')}…`;
}
