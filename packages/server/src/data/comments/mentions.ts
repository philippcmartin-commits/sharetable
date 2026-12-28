import { mentionsIn } from '@sharetable/shared';
import type { Id, NamedUser } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import { prepared } from '../memory/statements.ts';

/** Comments of one record. */
export interface Thread { baseId: Id<'base'>; recordId: Id<'record'> }

/**
 * Whether somebody who reads these comments may see the name behind an ID: of people they could choose in this base anyway, and of those who
 * have a comment here, because their names stand there. Someone with an interface only knows nobody else.
 */
export const mayNameHere = (db: Database, gate: Gate, { baseId, recordId }: Thread, userId: Id<'user'>): boolean => gate.mayName(userId, baseId)
  || prepared(db, 'SELECT 1 FROM comments WHERE record_id = ? AND author_id = ? AND deleted_at IS NULL LIMIT 1').get(recordId, userId) !== undefined;

/**
 * For people who have done something to the record: changed it, reacted, resolved or removed a comment, given it to somebody. Who works in the base
 * sees their names, also of those who have left. Who has an interface only learns that somebody did it.
 */
export function namedBeside(db: Database, gate: Gate, thread: Thread): (person: NamedUser | null) => NamedUser | null {
  if (gate.knowsPeople(thread.baseId)) return (person) => person;
  const asked = new Map<Id<'user'>, boolean>();
  return (person) => {
    if (!person) return null;
    const may = asked.get(person.id) ?? mayNameHere(db, gate, thread, person.id);
    asked.set(person.id, may);
    return may ? person : null;
  };
}

/** Names for the mentions in these texts, but only those that `mayNameHere` allows. Otherwise anybody could write the ID of a stranger into a comment and read their name. */
export function namesFor(db: Database, gate: Gate, thread: Thread, texts: readonly (string | null)[]): NamedUser[] {
  const ids = [...new Set(texts.flatMap((text) => (text === null ? [] : mentionsIn(text))))].filter((id) => mayNameHere(db, gate, thread, id));
  if (ids.length === 0) return [];
  return prepared(db, 'SELECT u.id, u.name FROM json_each(?) wanted JOIN users u ON u.id = wanted.value ORDER BY wanted.key').all(JSON.stringify(ids)).map((row) => ({ id: row['id'] as Id<'user'>, name: String(row['name']) }));
}
