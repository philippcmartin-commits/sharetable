import { createHmac } from 'node:crypto';
import { AppError } from '@toastable/shared';
import type { Id, Settings } from '@toastable/shared';
import { addressKey } from './addresses.ts';
import { HOUR, SECOND } from './context.ts';
import type { Accounts } from './context.ts';
import { countThisHour, thisHour } from './limits.ts';
import { sameText } from './secrets.ts';

/*
 * What slows strangers down who fill in forms or change records by link. Nobody signs in there, so all that can be counted is where a request
 * comes from and which link it uses.
 */
type Context = Pick<Accounts, 'data' | 'clock' | 'encryptionKey'>;

// no text
const signatureOf = (key: Buffer, linkId: Id<'formLink'>, at: string): string => createHmac('sha256', createHmac('sha256', key).update('start of a form').digest()).update(`${linkId} ${at}`).digest('base64url');

/** When the form was opened, signed. So it can come back with the answers, and nothing has to be stored for a form that nobody sends. */
export function startOf({ clock, encryptionKey }: Context, linkId: Id<'formLink'>): string {
  const at = String(clock().getTime());
  return `${at}.${signatureOf(encryptionKey, linkId, at)}`;
}
/** Milliseconds since then. A form can stay open for days, so there is no end. Refuses a start that this server didn't sign for this link. */
export function openFor({ clock, encryptionKey }: Context, linkId: Id<'formLink'>, startedAt: string): number {
  const [, at = '', signature = ''] = /^(\d{1,15})\.([\w-]{43})$/.exec(startedAt) ?? [];
  if (at === '' || !sameText(signatureOf(encryptionKey, linkId, at), signature)) throw new AppError('invalidRequest', 'Open the form again', { path: ['startedAt'] });
  const passed = clock().getTime() - Number(at);
  // The clock of the PC was changed. That is not the fault of whoever fills in the form.
  return passed < 0 ? Infinity : passed;
}

type Counted = 'formAnswersPerAddress' | 'formAnswersPerLink' | 'formSearchesPerAddress' | 'formFilesPerAddress' | 'linkChangesPerAddress' | 'linkChangesPerLink';
/** `of`: an address or the ID of a link. */
export interface Counter { what: Counted; of: string }
/** All addresses of one IPv6 network count as one, because one machine can use all of them. */
export const placeOf = (address: string): string => { const { own, network } = addressKey(address); return network ?? own; };

const bucketOf = ({ what, of }: Counter): string => `${what}:${of}`;
/** Refuses if one of them is used up for this hour. Counts nothing. */
export function needRoom(context: Context, settings: Settings, counters: readonly Counter[]): void {
  for (const counter of counters) {
    const { count, since } = thisHour(context, bucketOf(counter));
    if (count < settings[counter.what]) continue;
    const wait = Date.parse(since) + HOUR - context.clock().getTime();
    throw new AppError('tooManyRequests', counter.what.startsWith('link') ? 'Too many changes with this link. Try again later.' : 'Too much at once for this form. Try again later.', { retryAfter: Math.max(1, Math.ceil(wait / SECOND)) });
  }
}
export function countOne(context: Context, counters: readonly Counter[]): void {
  for (const counter of counters) countThisHour(context, bucketOf(counter));
}
