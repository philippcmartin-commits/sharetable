import { phrase } from '@sharetable/shared';
import type { DraftStep, Expression, Id, Said } from '@sharetable/shared';
import { at, listAt, textAt } from '../loose.ts';
import { firstOf } from './triggers.ts';
import { expressionOf } from './values.ts';
import { tried } from './names.ts';
import type { Names, Notes } from './names.ts';

/** An email, whether Airtable sent it itself or through a connected mailbox. Each setting is looked for under the names it has or could have, and what isn't found stays open. */
export function emailOf(id: Id<'step'>, inputs: unknown, names: Names, notes: Notes): DraftStep {
  const read = (setting: Said, there: unknown): Expression | undefined => (isNothing(there) ? undefined : tried(notes, setting, there, () => expressionOf(there, names)));
  const receivers = (setting: Said, ...keys: string[]): Expression | undefined => inOneText(read(setting, peopleThemselves(firstOf(inputs, ...keys))));
  const to = receivers(phrase('receivers|setting'), 'to', 'toEmails', 'recipients');
  const subject = read(phrase('subject|setting'), firstOf(inputs, 'subject'));
  const text = read(phrase('text of the email|setting'), firstOf(inputs, 'message', 'body', 'text', 'html'));
  const step = { id, type: 'sendEmail' as const, cc: receivers(phrase('copy to|setting'), 'cc', 'ccEmails') ?? null, replyTo: receivers(phrase('answers go to|setting'), 'replyTo', 'replyToEmail') ?? null };
  const hidden = firstOf(inputs, 'bcc', 'bccEmails');
  if (!isNothing(hidden)) notes.push({ setting: phrase('hidden copy|setting'), why: phrase('Emails here have no hidden copies'), original: hidden });
  const files = firstOf(inputs, 'attachments');
  if (!isNothing(files)) notes.push({ setting: phrase('attachments|setting'), why: phrase('Emails here have no attachments. A link to the record can stand in the text'), original: files });
  const sender = firstOf(inputs, 'fromName', 'senderName', 'fromAddress', 'from');
  if (!isNothing(sender)) notes.push({ setting: phrase('sender|setting'), why: phrase('Emails here have the name of the automation as their sender'), original: sender });
  return { ...step, ...(to ? { to } : {}), ...(subject ? { subject } : {}), ...(text ? { text } : {}) };
}
const isNothing = (there: unknown): boolean => there === undefined || there === null || there === '' || (Array.isArray(there) && there.length === 0);
/**
 * Airtable takes the address out of each person: `map(people, propertyGetter("email"))`, or a path that ends with it. Here a person is a receiver as they are,
 * so the address of an account stands in no run.
 */
function peopleThemselves(there: unknown, depth = 0): unknown {
  if (depth > 20 || typeof there !== 'object' || there === null) return there;
  if (Array.isArray(there)) return there.map((one) => peopleThemselves(one, depth + 1));
  const template = at(there, 'template');
  if (Array.isArray(template)) return { template: template.map((one) => peopleThemselves(one, depth + 1)) };
  const [list, getter] = textAt(there, 'fn') === 'map' ? listAt(there, 'args') : [];
  if (textAt(getter, 'fn') === 'propertyGetter' && listAt(getter, 'args')[0] === 'email') return list;
  const path = listAt(there, 'path');
  return textAt(there, '$ref') !== undefined && path.length > 2 && path.at(-1) === 'email' ? { ...there, path: path.slice(0, -1) } : there;
}
/** Fixed addresses are typed into one text, with commas between them. */
const inOneText = (expression: Expression | undefined): Expression | undefined =>
  (expression?.k === 'value' && Array.isArray(expression.value) ? { k: 'value', value: expression.value.join(', ') } : expression);
