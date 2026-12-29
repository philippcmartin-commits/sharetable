import { t, tCount, withNames } from '@toastable/shared';
import type { InboxEntry, InboxRecord } from '@toastable/shared';

/** What happened, for someone who sees the name of the record above it. */
export function sentence({ reason, by, field, link }: InboxEntry): string {
  const who = by?.name ?? (link === undefined ? t('Someone') : t('Somebody with the link “{link}”', { link }));
  switch (reason) {
    case 'mention': return t('{who} mentioned you', { who });
    case 'reply': return t('{who} replied to you', { who });
    case 'comment': return t('{who} wrote a comment', { who });
    case 'assigned': 
      if (by || link !== undefined) return field ? t('{who} put you into "{field}"', { who, field: field.name }) : t('{who} put you into a field for people', { who });
      return field ? t('You were put into "{field}"', { field: field.name }) : t('You were put into a field for people');
  }
}
/** The comment with names in place of IDs, on one line and without the signs for bold text or code. */
export function excerpt({ comment }: InboxEntry): string {
  if (!comment) return '';
  const names = new Map<string, string>(comment.mentions.map(({ id, name }) => [id, name]));
  return withNames(comment.text, (id) => names.get(id) ?? null).replace(/\*\*|~~|`/g, '').replace(/\s+/g, ' ').trim();
}
/** At the bell there is room for two digits. */
export const badge = (unread: number): string => (unread > 99 ? '99+' : String(unread));
export const bellLabel = (unread: number): string => (unread === 0 ? t('Notifications') : tCount(unread, 'Notifications, {count} unread', 'Notifications, {count} unread'));

export const isOfRecord = (one: InboxRecord, other: Pick<InboxRecord, 'tableId' | 'recordId'>): boolean => one.recordId === other.recordId && one.tableId === other.tableId;
const read = (record: InboxRecord): InboxRecord => ({ ...record, unread: 0, entries: record.entries.map((entry) => (entry.read ? entry : { ...entry, read: true })) });
/** The list after something was read. It keeps its order, so nothing jumps away under the pointer. null: everything. */
export const withRead = (records: readonly InboxRecord[], which: InboxRecord | null): InboxRecord[] => records.map((one) => (!which || isOfRecord(one, which) ? read(one) : one));
/** The next page behind what is there. A record that was read meanwhile can come a second time. */
export const joined = (records: readonly InboxRecord[], more: readonly InboxRecord[]): InboxRecord[] => [...records, ...more.filter((one) => !records.some((known) => isOfRecord(known, one)))];
