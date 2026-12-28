import { phrase } from '@sharetable/shared';
import type { Id, ParcelRecord } from '@sharetable/shared';
import { prepared } from '../../memory/statements.ts';
import type { Unpacking } from './records.ts';
import type { ArrivingTable } from './structure.ts';

const LONGEST = 10_000;
const MENTION = /@\[(usr[A-Za-z0-9]{14})\]/g;

/** The comments of a record that has just been written, inside the same transaction. Nobody is told about them. Returns how many arrived. */
export function arriveComments({ db, renewal, people, left, userId }: Unpacking, table: ArrivingTable, there: ParcelRecord, recordId: Id<'record'>): number {
  const where = `${table.name} / Comments`;
  /** By every comment that arrived: the first one of its thread. An answer to an answer belongs to the same thread. */
  const threads = new Map<string, string>();
  const seen = new Set<string>();
  let count = 0;
  for (const one of there.comments ?? []) {
    const author = people.find(one.author);
    const why = seen.has(one.id) ? phrase('Another comment has the same ID') : author === null ? phrase('Nobody knows who wrote this comment') : null;
    if (why !== null || author === null) { left.add({ where, what: 'value', how: 'missing', why: why ?? '', original: { record: there.number ?? there.id, text: one.text } }); continue; }
    seen.add(one.id);
    const text = one.text.replace(MENTION, (_, id: string) => `@[${people.find(id) ?? id}]`);
    if (text.length > LONGEST) left.add({ where, what: 'value', how: 'changed', why: phrase('This comment was too long and is cut'), original: { record: there.number ?? there.id, text } });
    const first = one.replyTo === null ? undefined : threads.get(one.replyTo);
    if (one.replyTo !== null && first === undefined) left.add({ where, what: 'value', how: 'changed', why: phrase('The comment that this one answers is not there, so it stands alone') });
    threads.set(one.id, first ?? one.id);
    prepared(db, 'INSERT INTO comments (id, record_id, reply_to, author_id, text, created_at, edited_at, brought_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      renewal.id('comment', `com${recordId}${one.id}`), recordId, first === undefined ? null : renewal.id('comment', `com${recordId}${first}`), author, text.slice(0, LONGEST),
      new Date(one.at).toISOString(), one.editedAt === null ? null : new Date(one.editedAt).toISOString(), userId,
    );
    count += 1;
  }
  return count;
}
