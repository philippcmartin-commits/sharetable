import { phrase } from '@sharetable/shared';
import type { Id, ParcelComment, Said } from '@sharetable/shared';
import { idFor } from '../ids.ts';
import { at, isLoose, textAt } from '../loose.ts';
import { instantOf } from './cells.ts';
import type { People } from './people.ts';

const MOST = 10_000;
const LONGEST = 200_000;

/** Comments of one record, oldest first. Mentions of people stay mentions, those of groups become their names. */
export function readComments(there: readonly unknown[], people: People, lose: (one: unknown, why: Said) => void): ParcelComment[] {
  const read = there.flatMap((one): ParcelComment[] => {
    const [id, author, time] = [textAt(one, 'id'), people.find(at(one, 'author')), instantOf(at(one, 'createdTime'))];
    const text = textOf(one, people).trim();
    if (id === undefined || author === null || time === null) { lose(one, phrase('This comment can’t be read')); return []; }
    if (text === '') { lose(one, phrase('This comment has no text')); return []; }
    const parent = textAt(one, 'parentCommentId');
    return [{ id: idFor('comment', id), replyTo: parent === undefined ? null : idFor('comment', parent), author, at: time, editedAt: instantOf(at(one, 'lastUpdatedTime')), text: text.slice(0, LONGEST) }];
  });
  const sorted = read.sort((a, b) => a.at.localeCompare(b.at));
  if (sorted.length > MOST) lose(null, phrase('Only the first {most} comments of a record come along', { most: String(MOST) }));
  return sorted.slice(0, MOST);
}
/** `@[usr…]` stands for somebody in `mentioned`. */
function textOf(one: unknown, people: People): string {
  const mentioned = at(one, 'mentioned');
  return (textAt(one, 'text') ?? '').replace(/@\[([A-Za-z0-9]{1,40})\]/g, (whole, id: string) => {
    const who = isLoose(mentioned) ? at(mentioned, id) : undefined;
    if (!isLoose(who)) return whole;
    const name = textAt(who, 'displayName') ?? textAt(who, 'name') ?? id;
    if (textAt(who, 'type') === 'userGroup') return `@${name}`;
    const user: Id<'user'> | null = people.find({ id, email: textAt(who, 'email'), name });
    return user === null ? `@${name}` : `@[${user}]`;
  });
}
