import { isId, isMailAddress } from '@sharetable/shared';
import type { Expression, Id } from '@sharetable/shared';
import { accountAddress } from '../../data/mail/stepReceivers.ts';
import type { StoredReceiver } from '../../data/mail/stepReceivers.ts';
import type { RecordStore } from '../../data/records/store.ts';
import { StepFailure } from './failures.ts';
import { entriesOf, textOf } from './text.ts';
import { evaluate, sourceOf } from './values.ts';
import type { Scope } from './values.ts';

/** What the setting is called, for messages. They never repeat a value: it can come from a record. */
type Setting = 'To' | 'Copy to' | 'Answers go to';
/** Between two addresses, but only in what the builder typed. In a value it would let whoever wrote that value add receivers of their own. */
const BETWEEN = /[,;\r\n]+/;
type Part = { typed: string } | { entries: unknown[]; from: Expression };

/**
 * Who a mail goes to. A value is exactly one address or one person, or a list of them. Typed text and values between two separators have to be one
 * address together, so "orders+{Number}@example.com" works and "{Name} <{Email}>" doesn't.
 */
export function receiversIn(expression: Expression, setting: Setting, scope: Scope, store: Pick<RecordStore, 'db'>): StoredReceiver[] {
  const places: Part[][] = [[]];
  for (const part of partsOf(expression)) {
    if (part.k !== 'value') { places.at(-1)?.push({ entries: entriesOf(evaluate(part, scope)), from: part }); continue; }
    const [first = '', ...others] = String(evaluate({ k: 'text', parts: [part] }, scope)).split(BETWEEN);
    places.at(-1)?.push({ typed: first });
    for (const typed of others) places.push([{ typed }]);
  }
  const found = places.flatMap((parts): unknown[] => {
    if (parts.every((part) => 'entries' in part || part.typed.trim() === '')) return parts.flatMap((part) => ('entries' in part ? part.entries : []));
    return [parts.map((part) => {
      if ('typed' in part) return part.typed;
      if (part.entries.length > 1) throw new StepFailure(`“${setting}” has a list in the middle of an address.`);
      return textOf(part.entries, sourceOf(part.from, scope), scope.base);
    }).join('')];
  });
  return found.map((one, index) => receiver(one, setting, index + 1, store));
}
const partsOf = (expression: Expression): Expression[] => (expression.k === 'text' ? expression.parts.flatMap(partsOf) : [expression]);

function receiver(value: unknown, setting: Setting, place: number, store: Pick<RecordStore, 'db'>): StoredReceiver {
  if (typeof value === 'object' && value !== null && 'id' in value && isId('user', value.id)) {
    const account = accountAddress(store.db, value.id as Id<'user'>);
    if (!account) throw new StepFailure(`Number ${place} in “${setting}” is a person who has no active account any more.`);
    return { userId: value.id as Id<'user'>, name: account.name };
  }
  const address = typeof value === 'string' ? value.trim() : '';
  if (!isMailAddress(address)) throw new StepFailure(`Number ${place} in “${setting}” is not a single email address. A value from a record can only be one address, without a name or a second one.`);
  return { address };
}
/** Each of them once, also when one is in "To" and in "Copy to". Upper and lower case are the same mailbox nearly everywhere. */
export function eachOnce(lists: readonly StoredReceiver[][]): StoredReceiver[][] {
  const seen = new Set<string>();
  return lists.map((list) => list.filter((one) => { const key = 'userId' in one ? one.userId : one.address.toLowerCase(); return !seen.has(key) && seen.add(key); }));
}
